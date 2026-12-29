/**
 * Shared chamber files: the bytes of every uploaded document live in the private Supabase Storage
 * bucket "chamber-files" at `<chamberId>/<docId>-<safe name>`, so every member can open them on any device.
 * A private document (a private case's file, a Law Book PDF — see lib/privateSplit.ts) goes instead to
 * `users/<userId>/<docId>-<safe name>`, which only that person can read (policies in supabase/personal.sql).
 * When a document becomes private (or shared again) its file is moved to the right folder.
 *
 * - This device's IndexedDB (lib/files.ts) stays the cache: a file is read from it first, and a file
 *   downloaded from the chamber is put there under its synced `blobKey`.
 * - An upload that fails (offline, server trouble) is never lost: the bytes stay on this device, the
 *   document is queued in `lb.files.pending.v1` and retried after growing waits, when the connection returns,
 *   when the app is looked at again and when it opens. One the server refuses is tried again only when asked.
 * - A queue entry says whose file it is. Another person using this browser never drops it; signing out keeps
 *   the bytes of every queued file (lib/cloud/forgetOnSignOut.ts).
 * - Deleting a document removes its file from the server only once the deletion itself has been saved there and
 *   the document did not come back (a colleague was editing it).
 * - "new" and "mine" (this device only) modes never touch the server.
 *
 * Talks to storage only through the small `LocalFiles` / `RemoteFiles` interfaces so tests can inject fakes.
 */
import type { DocFile } from '../../types';
import { deleteFile as idbDelete, getFile as idbGet, putFileAt as idbPut } from '../files';
import { DOCS } from '../i18n-docs';
import { privateStatus, subscribePrivate } from '../privateData';
import { getDb, getMode, privatePart, privateReady, subscribe, updateDb } from '../store';
import { friendlyError, storedLogin, supabase, supabaseKey, supabaseUrl } from './client';
import { getSyncStatus, subscribeSync } from './sync';

export const BUCKET = 'chamber-files';
/** Per-file limit set on the bucket (supabase/storage.sql). */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export interface LocalFiles {
  get(key: string): Promise<Blob | undefined>;
  put(key: string, blob: Blob): Promise<void>;
  remove(key: string): Promise<void>;
}
export interface RemoteFiles {
  /** Upload (or overwrite) one object. `onProgress` gets 0…1. */
  upload(path: string, blob: Blob, onProgress?: (fraction: number) => void): Promise<void>;
  download(path: string): Promise<Blob>;
  /** Removing a path that is not there is not an error. */
  remove(path: string): Promise<void>;
}

const idbLocal: LocalFiles = { get: idbGet, put: idbPut, remove: idbDelete };

/** A sentence in the language chosen in the app. These messages are shown as they are, by pages and components alike. */
function say(key: keyof typeof DOCS, vars: Record<string, string> = {}): string {
  let lang: 'en' | 'ur' = 'en';
  try {
    if (window.localStorage.getItem('lb.lang') === 'ur') lang = 'ur';
  } catch {
    /* storage unavailable */
  }
  return Object.entries(vars).reduce((s, [k, v]) => s.split(`{${k}}`).join(v), DOCS[key][lang] as string);
}

/** `refused`: the server looked at it and said no, so trying the same again will not help. */
type StorageProblem = Error & { notFound?: boolean; denied?: boolean; refused?: boolean };
/** Each problem the app can explain has a sentence in English and Urdu (docs.err.* in lib/i18n-docs.ts). */
function storageError(e: unknown): StorageProblem {
  const err = e as { message?: string; statusCode?: string | number; status?: number };
  const m = err?.message ?? String(e);
  const code = Number(err?.statusCode) || Number(err?.status) || 0;
  if (/\bjwt\b|"exp" claim/i.test(m)) return new Error(say('docs.err.login')); // the login is being renewed
  if (code === 413 || /maximum allowed size|Payload too large|too large/i.test(m)) return Object.assign(new Error(say('docs.err.tooBig')), { refused: true });
  if (code === 404 || /not found/i.test(m)) return Object.assign(new Error(say('docs.err.gone')), { notFound: true });
  if (code === 402 || /quota/i.test(m)) return Object.assign(new Error(say('docs.err.full')), { refused: true });
  if (code === 403 || /row-level security|Unauthorized|permission/i.test(m)) return Object.assign(new Error(say('docs.err.denied')), { denied: true, refused: true });
  return Object.assign(new Error(friendlyError(e)), { refused: code >= 400 && code < 500 && ![401, 408, 409, 423, 429].includes(code) });
}

/** Supabase Storage. Uploads go through XHR so we can show real progress; the rest through supabase-js. */
export function supabaseFiles(): RemoteFiles {
  const sb = supabase();
  const bucket = () => sb.storage.from(BUCKET);
  return {
    async upload(path, blob, onProgress) {
      const contentType = blob.type || 'application/octet-stream';
      if (typeof XMLHttpRequest === 'undefined') {
        const { error } = await bucket().upload(path, blob, { upsert: true, contentType });
        if (error) throw storageError(error);
        onProgress?.(1);
        return;
      }
      const { data, error } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw error ?? new Error('Please log in again.');
      const url = `${supabaseUrl}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        xhr.setRequestHeader('authorization', `Bearer ${token}`);
        xhr.setRequestHeader('apikey', supabaseKey);
        xhr.setRequestHeader('x-upsert', 'true');
        xhr.setRequestHeader('cache-control', 'max-age=3600');
        xhr.setRequestHeader('content-type', contentType);
        // A big file on a slow line may take long, but one that stands still would hold up every file after it.
        let still: ReturnType<typeof setTimeout>;
        const moving = () => {
          clearTimeout(still);
          still = setTimeout(() => {
            reject(new TypeError('Failed to fetch (timeout)'));
            xhr.abort();
          }, 60_000);
        };
        moving();
        xhr.onloadend = () => clearTimeout(still);
        xhr.upload.onprogress = (e) => {
          moving();
          if (e.lengthComputable && e.total) onProgress?.(e.loaded / e.total);
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress?.(1);
            return resolve();
          }
          let body: { message?: string; error?: string; statusCode?: string } = {};
          try {
            body = JSON.parse(xhr.responseText);
          } catch {
            /* not JSON */
          }
          reject(Object.assign(new Error(body.message ?? body.error ?? `Upload failed (${xhr.status})`), { statusCode: body.statusCode, status: xhr.status }));
        };
        xhr.onerror = () => reject(new TypeError('Failed to fetch'));
        xhr.send(blob);
      });
    },
    async download(path) {
      const { data, error } = await bucket().download(path);
      if (error || !data) throw storageError(error ?? new Error('not found'));
      return data;
    },
    async remove(path) {
      const { error } = await bucket().remove([path]);
      if (error && !/not found/i.test(error.message)) throw storageError(error);
    },
  };
}

let injected: { local?: LocalFiles; remote?: RemoteFiles } = {};
/** Tests: use fake storage. Pass {} to go back to IndexedDB + Supabase. */
export function setFileBackends(b: { local?: LocalFiles; remote?: RemoteFiles }) {
  injected = b;
}
const local = () => injected.local ?? idbLocal;
const remote = () => injected.remote ?? supabaseFiles();

// ── Helpers ──────────────────────────────────────────────────────────────────
function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const m = String((e as { message?: string })?.message ?? e);
  return /Failed to fetch|NetworkError|network|Load failed|fetch failed|timeout|ECONN|ENOTFOUND/i.test(m);
}

/** The chamber this device is signed in to, or null when not signed in. */
export function cloudChamberId(): string | null {
  return getMode() === 'cloud' ? getDb().chamber.id : null;
}

/** Storage keys allow few characters safely: keep letters, digits, dot, dash, underscore. */
export function safeFileName(name: string): string {
  const clean = name
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.]+|_+$/g, '');
  if (clean.length <= 100) return clean || 'file';
  const dot = clean.lastIndexOf('.');
  const ext = dot > 0 && clean.length - dot <= 10 ? clean.slice(dot) : '';
  return clean.slice(0, 100 - ext.length) + ext;
}

export function storagePathFor(chamberId: string, doc: Pick<DocFile, 'id' | 'name'>): string {
  return `${chamberId}/${doc.id}-${safeFileName(doc.name)}`;
}

/** The folder only `userId` can read. */
export const privateFolder = (userId: string) => `users/${userId}/`;
export function privatePathFor(userId: string, doc: Pick<DocFile, 'id' | 'name'>): string {
  return `${privateFolder(userId)}${doc.id}-${safeFileName(doc.name)}`;
}

/** True when this document is one of the signed-in person's private items (its file belongs in their own folder). */
function isPrivateDoc(docId: string): boolean {
  return !!privatePart()?.docs.some((d) => d.id === docId);
}

/** Where a document's bytes go now: the chamber folder, or the signed-in person's own folder for a private document. */
export function pathFor(chamberId: string, doc: Pick<DocFile, 'id' | 'name'>): string {
  return isPrivateDoc(doc.id) ? privatePathFor(getDb().me.id, doc) : storagePathFor(chamberId, doc);
}

/** Local cache key for a document's bytes. */
export const cacheKey = (doc: Pick<DocFile, 'id' | 'blobKey'>) => doc.blobKey ?? `doc:${doc.id}`;

export function formatBytes(n: number): string {
  if (n >= 1024 * 1024 * 1024) return `${Number((n / 1024 / 1024 / 1024).toFixed(2))} GB`;
  if (n >= 1024 * 1024) return `${Number((n / 1024 / 1024).toFixed(1))} MB`;
  return n <= 0 ? '0 KB' : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** A friendly sentence when a file is too big for the chamber storage, else null. Only applies in cloud mode. */
export function tooBigMessage(file: { name: string; size: number }): string | null {
  if (!cloudChamberId() || file.size <= MAX_FILE_BYTES) return null;
  return say('docs.err.over', { name: file.name, size: formatBytes(file.size) });
}

/** Bytes this chamber's uploaded files take on the server. */
export function storageUsed(docs: DocFile[]): number {
  return docs.filter((d) => d.storagePath).reduce((n, d) => n + (d.size ?? d.sizeKb * 1024), 0);
}

// ── Pending queue (survives reloads) ─────────────────────────────────────────
const PENDING = 'lb.files.pending.v1';
/**
 * `userId` is whose it is, `blobKey` where the bytes are on this device and `private` that only its owner may send it;
 * entries from before Dec 2026 have none of these.
 */
export type PendingOp =
  | { op: 'upload'; chamberId: string; docId: string; userId?: string; blobKey?: string; private?: boolean }
  | { op: 'delete'; chamberId: string; path: string; userId?: string };

function readQueue(): PendingOp[] {
  try {
    const raw = window.localStorage.getItem(PENDING);
    const q = raw ? (JSON.parse(raw) as PendingOp[]) : [];
    return Array.isArray(q) ? q : [];
  } catch {
    return [];
  }
}
function writeQueue(q: PendingOp[]) {
  try {
    if (q.length) window.localStorage.setItem(PENDING, JSON.stringify(q));
    else window.localStorage.removeItem(PENDING);
  } catch {
    /* storage full — the retry will just not survive a reload */
  }
  emit();
}
const sameOp = (a: PendingOp, b: PendingOp) =>
  a.op === b.op && a.chamberId === b.chamberId && (a.op === 'upload' ? a.docId === (b as typeof a).docId : a.path === (b as typeof a).path);
function enqueue(op: PendingOp) {
  const q = readQueue();
  const had = q.find((x) => sameOp(x, op));
  if (!had) writeQueue([...q, op]);
  else if (!had.userId || had.userId === op.userId) writeQueue(q.map((x) => (x === had ? op : x))); // an old entry lacks some of this
}
function dequeue(op: PendingOp) {
  writeQueue(readQueue().filter((x) => !sameOp(x, op)));
}
export function pendingOps(): PendingOp[] {
  return readQueue();
}
/** Some file of the chamber on screen is still on its way to the server (one it refused will never get there). */
export function filesWaiting(): boolean {
  const id = cloudChamberId();
  const refused = (docId: string) => {
    const l = live.get(docId);
    return l?.state === 'failed' && !!l.refused;
  };
  return readQueue().some((o) => o.op === 'upload' && o.chamberId === id && !refused(o.docId) && getDb().docs.some((d) => d.id === o.docId && !d.storagePath));
}
/** Forget everything queued for one person (their account was deleted). */
export function dropPendingOf(userId: string) {
  writeQueue(readQueue().filter((o) => o.userId !== userId));
}

// ── Upload state (for badges and progress) ───────────────────────────────────
/** `refused`: the server said no, so it is tried again only when the person asks (`retryUpload`). */
export type UploadState = { state: 'uploading'; progress: number } | { state: 'pending'; error: string; refused?: boolean };
const live = new Map<string, { state: 'uploading'; progress: number } | { state: 'failed'; error: string; refused?: boolean }>();
const listeners = new Set<() => void>();
let version = 0;
function emit() {
  version++;
  listeners.forEach((fn) => fn());
}
export function subscribeUploads(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
/** Changes whenever any upload state changes (for useSyncExternalStore). */
export function uploadsVersion(): number {
  return version;
}
/** null when the file is uploaded (or this is not a cloud chamber). */
export function uploadState(doc: Pick<DocFile, 'id' | 'storagePath'>): UploadState | null {
  const l = live.get(doc.id);
  if (l?.state === 'uploading') return l;
  const chamberId = cloudChamberId();
  if (!chamberId || doc.storagePath) return null;
  if (readQueue().some((o) => o.op === 'upload' && o.chamberId === chamberId && o.docId === doc.id))
    return { state: 'pending', error: l?.error ?? '', refused: !!l?.refused };
  return null;
}

// ── Upload / download / delete ───────────────────────────────────────────────
/** Record where the file landed on the server (synced to every member). False if the row is gone. */
function recordUploaded(chamberId: string, docId: string, path: string, size: number): boolean {
  if (cloudChamberId() !== chamberId) return false;
  if (!getDb().docs.some((d) => d.id === docId)) return false;
  updateDb((db) => {
    const d = db.docs.find((x) => x.id === docId);
    if (d) {
      d.storagePath = path;
      d.size = size;
    }
  });
  return true;
}

const uploadOf = (chamberId: string, doc: DocFile): PendingOp => ({
  op: 'upload',
  chamberId,
  docId: doc.id,
  userId: getDb().me.id,
  blobKey: cacheKey(doc),
  ...(isPrivateDoc(doc.id) && { private: true }),
});

async function uploadOne(chamberId: string, doc: DocFile, blob: Blob, onProgress?: (fraction: number) => void): Promise<boolean> {
  const op = uploadOf(chamberId, doc);
  enqueue(op); // before trying: a crash or closed tab mid-upload is retried next time
  const path = pathFor(chamberId, doc);
  const failed = (error: string, refused = false) => {
    live.set(doc.id, { state: 'failed', error, refused });
    emit();
    return false;
  };
  if (blob.size > MAX_FILE_BYTES) return failed(say('docs.err.tooBig'), true); // brought from this device's own practice
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return failed(say('docs.err.offline'));
  live.set(doc.id, { state: 'uploading', progress: 0 });
  emit();
  try {
    await remote().upload(path, blob, (f) => {
      live.set(doc.id, { state: 'uploading', progress: f });
      onProgress?.(f);
      emit();
    });
    live.delete(doc.id);
    retryWait = FIRST_WAIT;
    if (recordUploaded(chamberId, doc.id, path, blob.size)) dequeue(op);
    else if (cloudChamberId() === chamberId) {
      // Deleted while it was uploading: don't leave the object behind.
      dequeue(op);
      await remote().remove(path).catch(() => {});
    } else emit(); // signed out / switched chamber mid-upload: keep it queued for that chamber
    return true;
  } catch (e) {
    if (isNetworkError(e)) {
      retryLater();
      return failed(say('docs.err.offline'));
    }
    const err = storageError(e);
    if (!err.refused) retryLater();
    return failed(err.denied ? say('docs.err.noUpload') : err.message, err.refused);
  }
}

/**
 * In a cloud chamber, put a just-saved document's bytes on the chamber server.
 * Returns 'local' outside cloud mode, 'uploaded' on success, 'pending' when it will be retried.
 */
export async function shareDocument(doc: DocFile, blob: Blob, onProgress?: (fraction: number) => void): Promise<'local' | 'uploaded' | 'pending'> {
  const chamberId = cloudChamberId();
  if (!chamberId) return 'local';
  return (await uploadOne(chamberId, doc, blob, onProgress)) ? 'uploaded' : 'pending';
}

// ── What may be done now ─────────────────────────────────────────────────────
/** The server has this device's document list, and this device has the server's: what is not in it was deleted. */
const sharedSettled = () => ['saved', 'off'].includes(getSyncStatus().status);
const privateSettled = () => ['synced', 'off'].includes(privateStatus());
/** This person's private documents are known, so one that is not among them is a shared one. */
const privateKnown = () => privateReady() || privateStatus() === 'off';

/** A document row naming the file of one of this person's private documents. Only a made-up one does: its bytes never go to the chamber. */
function borrowsPrivate(doc: DocFile): boolean {
  const same = (a?: string, b?: string) => !!a && a === b;
  return !!privatePart()?.docs.some((d) => d.id !== doc.id && (same(d.blobKey, doc.blobKey) || same(d.storagePath, doc.storagePath)));
}

/** A queued deletion can go ahead: it is this person's, and the server no longer lists (or will never list) the document. */
function deletable(op: PendingOp & { op: 'delete' }): boolean {
  const owner = op.userId ?? /^users\/([^/]+)\//.exec(op.path)?.[1];
  if (owner && owner !== getDb().me.id) return false; // waits for the person who deleted it
  return sharedSettled() && (privateSettled() || !op.path.startsWith('users/'));
}

/** The chamber and person whose documents were checked by `queueForgotten` ('' until then). */
let checked = '';
const session = (chamberId: string) => `${chamberId}.${getDb().me.id}`;

/**
 * A document with no copy on the server whose bytes are here, and that nothing is waiting to send (an entry an older
 * version dropped, or a file over 25 MB): queue it, so it is sent when it can be and signing out keeps it.
 */
async function queueForgotten(chamberId: string): Promise<void> {
  if (!privateKnown()) return;
  const who = session(chamberId);
  for (const doc of getDb().docs) {
    if (doc.storagePath || !doc.blobKey || borrowsPrivate(doc)) continue;
    const op = uploadOf(chamberId, doc);
    if (readQueue().some((x) => sameOp(x, op) && x.userId)) continue;
    const bytes = await local().get(doc.blobKey).catch(() => undefined);
    if (cloudChamberId() !== chamberId || session(chamberId) !== who) return;
    if (bytes && !getDb().docs.find((d) => d.id === doc.id)?.storagePath) enqueue(op);
  }
  checked = who;
}

let retrying: Promise<void> | null = null;

async function runPending(): Promise<void> {
  const chamberId = cloudChamberId();
  if (!chamberId) return;
  const me = getDb().me.id;
  await queueForgotten(chamberId);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  for (const op of readQueue()) {
    if (cloudChamberId() !== chamberId || getDb().me.id !== me) return;
    if (op.chamberId !== chamberId) continue;
    if (op.op === 'delete') {
      if (!deletable(op)) continue;
      if (getDb().docs.some((d) => d.storagePath === op.path)) {
        dequeue(op); // the document came back (a colleague was working on it): it needs its file
        continue;
      }
      try {
        await remote().remove(op.path);
        dequeue(op);
      } catch (e) {
        if (isNetworkError(e)) retryLater();
        else dequeue(op); // permission etc.: retrying will not help
      }
      continue;
    }
    if (op.private && op.userId !== me) continue; // another person's, whatever a shared row with its id says
    const doc = getDb().docs.find((d) => d.id === op.docId);
    if (doc?.storagePath) {
      dequeue(op);
      continue;
    }
    if (!doc) {
      // Another person's private file, or this person's that has not loaded yet, waits. Missing from the full list: deleted.
      if (op.userId === me && sharedSettled() && privateSettled()) dequeue(op);
      continue;
    }
    const l = live.get(doc.id);
    if (l?.state === 'uploading' || l?.refused) continue; // first try still running, or it would be refused again
    if (!op.blobKey && borrowsPrivate(doc)) continue;
    const blob = await local().get(op.blobKey ?? cacheKey(doc)).catch(() => null);
    if (blob === null) continue; // this device's storage did not answer: next time
    if (!blob) {
      dequeue(op); // bytes gone from this device: nothing left to send
      continue;
    }
    await uploadOne(chamberId, doc, blob);
  }
  await relocateAll(chamberId);
}

// ── Moving a file when its document becomes private or shared again ──────────
/** A document whose file sits in the wrong folder for its privacy, and where it should go. */
function misplaced(chamberId: string): { doc: DocFile; to: string }[] {
  const me = getDb().me.id;
  const mine = privateFolder(me);
  const out: { doc: DocFile; to: string }[] = [];
  for (const doc of getDb().docs) {
    const at = doc.storagePath;
    if (!at) continue;
    const inMine = at.startsWith(mine);
    // Only files in the chamber folder or this person's own folder are ever moved by this device.
    if (!inMine && !at.startsWith(`${chamberId}/`)) continue;
    const want = isPrivateDoc(doc.id);
    // Out of the own folder only for the document the file was stored for, never because a shared row says so.
    if (inMine && !want && (!privateKnown() || !at.startsWith(`${mine}${doc.id}-`) || borrowsPrivate(doc))) continue;
    if (want !== inMine) out.push({ doc, to: want ? privatePathFor(me, doc) : storagePathFor(chamberId, doc) });
  }
  return out;
}

async function relocateAll(chamberId: string): Promise<void> {
  for (const { doc, to } of misplaced(chamberId)) {
    if (cloudChamberId() !== chamberId) return;
    const from = doc.storagePath!;
    try {
      const got = await getBlob(doc);
      if (!got) continue;
      await remote().upload(to, got.blob);
      if (cloudChamberId() !== chamberId) return;
      updateDb((db) => {
        const d = db.docs.find((x) => x.id === doc.id);
        if (d && d.storagePath === from) d.storagePath = to;
      });
      try {
        await remote().remove(from);
      } catch (e) {
        if (isNetworkError(e)) enqueue({ op: 'delete', chamberId, path: from });
      }
    } catch {
      /* offline or refused: tried again next time */
    }
  }
}

/** Retry every queued upload/delete for the chamber this device is in now (one run at a time). */
export function retryPending(): Promise<void> {
  // .finally, not try/finally inside: a run with nothing to await must not clear this before it is set.
  retrying ??= runPending()
    .catch((e) => console.warn('Could not finish the waiting uploads', e))
    .finally(() => {
      retrying = null;
    });
  return retrying;
}
/** The same, but after the run under way, which may already have passed what was just added. */
const runAfter = () => void Promise.resolve(retrying).then(retryPending);

/** "Try again" on a file the server refused. */
export function retryUpload(docId: string) {
  live.delete(docId);
  emit();
  runAfter();
}

const FIRST_WAIT = 5000;
const LONGEST_WAIT = 15 * 60_000; // a big file on mobile data must not be sent over and over
let retryWait = FIRST_WAIT;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
/** Something failed that may work later although the browser still says it is online: try again after a while. */
function retryLater() {
  if (!stopWatch || retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    runAfter();
  }, retryWait);
  retryWait = Math.min(retryWait * 2, LONGEST_WAIT);
}

/**
 * The bytes of a document: this device's cache first; otherwise, in a cloud chamber, download from
 * the chamber server and cache them. null when the file is nowhere this device can reach.
 */
export async function getBlob(doc: DocFile): Promise<{ blob: Blob; remote: boolean } | null> {
  const key = cacheKey(doc);
  const hit = await local().get(key).catch(() => undefined);
  if (hit) return { blob: hit, remote: false };
  if (!doc.storagePath || !cloudChamberId()) return null;
  let blob: Blob;
  try {
    blob = await remote().download(doc.storagePath);
  } catch (e) {
    throw isNetworkError(e) ? new Error(say('docs.err.offlineOpen')) : storageError(e);
  }
  if (!blob.type && doc.mime) blob = new Blob([blob], { type: doc.mime });
  await local()
    .put(key, blob)
    .catch(() => {}); // cache full: still open it
  return { blob, remote: true };
}

/**
 * In a cloud chamber, remove a deleted document's object from the server. It waits in the queue until the deletion
 * itself has been saved: until then a colleague's edit can bring the document back, and it must still have its file.
 */
export function removeShared(doc: DocFile): void {
  const chamberId = cloudChamberId();
  if (!chamberId) return;
  dequeue({ op: 'upload', chamberId, docId: doc.id });
  live.delete(doc.id);
  if (!doc.storagePath) return;
  enqueue({ op: 'delete', chamberId, path: doc.storagePath, userId: getDb().me.id });
  runAfter();
}

export interface BringResult {
  total: number;
  uploaded: number;
  /** Will be retried from this device once it is in the chamber. */
  pending: number;
  /** Over 25 MB: kept on this device only. */
  tooBig: string[];
  /** storagePath and size for each uploaded document. */
  paths: Record<string, { storagePath: string; size: number }>;
}

/** One sentence for the person who just brought their files into a chamber. */
export function bringSummary(r: BringResult): string {
  const parts = [`Copied ${r.uploaded} of ${r.total} file${r.total === 1 ? '' : 's'} to the chamber.`];
  if (r.pending) parts.push(`${r.pending} could not be uploaded just now — they stay on this device and will be retried automatically.`);
  if (r.tooBig.length) parts.push(`Over 25 MB, kept on this device only: ${r.tooBig.join(', ')}.`);
  return parts.join(' ');
}

/**
 * Moving this device's own practice into a new chamber: upload every local file (continue on error).
 * Failures are queued for the new chamber and retried once this device is signed in to it.
 */
export async function uploadLocalFiles(chamberId: string, docs: DocFile[], onProgress?: (p: { done: number; total: number; name: string }) => void): Promise<BringResult> {
  const withBytes = docs.filter((d) => d.blobKey);
  const res: BringResult = { total: withBytes.length, uploaded: 0, pending: 0, tooBig: [], paths: {} };
  const keep = (doc: DocFile) => enqueue({ op: 'upload', chamberId, docId: doc.id, userId: storedLogin()?.id, blobKey: cacheKey(doc) });
  let done = 0;
  for (const doc of withBytes) {
    onProgress?.({ done, total: withBytes.length, name: doc.name });
    const blob = await local()
      .get(cacheKey(doc))
      .catch(() => undefined);
    if (!blob) {
      res.total--; // listed, but its bytes are not on this device
    } else if (blob.size > MAX_FILE_BYTES) {
      res.tooBig.push(doc.name);
      keep(doc); // never sent, but signing out must not delete the only copy
    } else {
      const path = storagePathFor(chamberId, doc);
      try {
        await remote().upload(path, blob);
        res.paths[doc.id] = { storagePath: path, size: blob.size };
        res.uploaded++;
      } catch {
        keep(doc);
        res.pending++;
      }
    }
    done++;
  }
  onProgress?.({ done, total: withBytes.length, name: '' });
  return res;
}

// ── Lifecycle ────────────────────────────────────────────────────────────────
let stopWatch: (() => void) | null = null;
/** Something can be done now that could not before (failures wait for `retryLater`). */
function due(chamberId: string): boolean {
  if (checked !== session(chamberId) && privateKnown()) return true;
  if (misplaced(chamberId).length) return true;
  const { me, docs } = getDb();
  return readQueue().some((o) => {
    if (o.chamberId !== chamberId) return false;
    if (o.op === 'delete') return deletable(o);
    return !live.has(o.docId) && !(o.private && o.userId !== me.id) && docs.some((d) => d.id === o.docId);
  });
}

/** Call when the app is showing a cloud chamber: retry now ("next app open"), whenever we come back online and when the app is looked at again. */
export function watchPendingUploads(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (!stopWatch) {
    const again = () => {
      retryWait = FIRST_WAIT;
      runAfter();
    };
    window.addEventListener('online', again);
    window.addEventListener('focus', again);
    // A document made private (or shared again): move its file to the right folder soon after. The same moment serves
    // for private items that have just loaded and deletions that have just been saved.
    let t: ReturnType<typeof setTimeout> | null = null;
    const look = () => {
      const id = cloudChamberId();
      if (!id || t || !due(id)) return;
      t = setTimeout(() => {
        t = null;
        runAfter();
      }, 1500);
    };
    const offs = [subscribe(look), subscribeSync(look), subscribePrivate(look)];
    stopWatch = () => {
      window.removeEventListener('online', again);
      window.removeEventListener('focus', again);
      offs.forEach((off) => off());
      if (t) clearTimeout(t);
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
      retryWait = FIRST_WAIT;
      checked = '';
      for (const [id, l] of live) if (l.state === 'failed') live.delete(id); // the next person gets a try of their own
      stopWatch = null;
    };
  }
  void retryPending();
  return () => stopWatch?.();
}
