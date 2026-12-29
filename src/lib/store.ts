/**
 * The practice's data: on this device (localStorage) when not signed in, or the chamber's cloud copy.
 *
 * - "new" mode: nothing saved yet; reads return an empty practice (plus the reference library).
 * - "mine" mode: the first edit saves the practice on this device; from then on that copy is the truth.
 * - "cloud" mode: signed in to a chamber (see lib/cloud/sync.ts).
 *
 * All reads go through repo.ts (which calls getDb()); all writes go through updateDb().
 *
 * In a cloud chamber a "private layer" (lib/privateData.ts) may be attached: getDb() then lays the signed-in
 * person's private items over the chamber's shared copy, and updateDb() splits every edit so private items
 * go only to their private store and never into the shared copy (see lib/privateSplit.ts).
 */
import { createStore, del, get, set } from 'idb-keyval';
import { courts, statutes, templates } from '../data/library';
import type { Db, Member } from '../types';
import { emptyPrivate, overlayPrivate, splitPrivate, type PrivatePart } from './privateSplit';

const KEY = 'lb.db.v1';
export type Mode = 'new' | 'mine' | 'cloud';

/** The person using this device before they sign in: the only member of their own practice. */
export const DEVICE_ME: Member = { id: 'me', name: '', email: '', role: 'senior' };

/** An empty practice: nothing of the person's own yet, only the reference library that ships with the app. */
export function newPractice(): Db {
  return {
    chamber: { id: 'device', name: 'My practice', members: [{ ...DEVICE_ME }] },
    me: { ...DEVICE_ME },
    courts: [...courts],
    statutes: [...statutes],
    templates: [...templates],
    cases: [],
    clients: [],
    causeList: [],
    diary: [],
    notifications: [],
    books: [],
    docs: [],
    fees: [],
    tasks: [],
    deadlines: [],
    precedents: [],
    expenses: [],
    settings: [],
    userTemplates: [],
  };
}
/** One empty-practice object for every read until something is saved (React compares by reference). */
let fresh: Db | null = null;
const emptyPractice = (): Db => (fresh ??= newPractice());

/** When signed in to a chamber, the cloud copy replaces the device copy (see lib/cloud/sync.ts). */
let cloud: { db: Db; onLocalChange: (db: Db) => void } | null = null;

/** The signed-in person's private items in a cloud chamber (lib/privateData.ts provides it). */
export interface PrivateLayer {
  /** The signed-in member's id. */
  meId: string;
  get(): PrivatePart;
  /** Keep a new private part (called by updateDb; must not call back into the store). */
  set(p: PrivatePart): void;
  /** The private part last agreed with the server, to tell this device's own edits (null: none yet). */
  base(): PrivatePart | null;
  /** Which of the server's copies that was ('': none yet). */
  seen?(): string;
  /** True once the person's private store has been reached at least once: only then do Law Books move into it. */
  ready(): boolean;
}
let layer: PrivateLayer | null = null;
let overlaid: { shared: Db; priv: PrivatePart; base: PrivatePart | null; db: Db } | null = null;

/** Attach (or with null, detach) the private layer. Only takes effect in cloud mode. */
export function setPrivateLayer(l: PrivateLayer | null) {
  layer = l;
  overlaid = null;
  listeners.forEach((fn) => fn());
}
/** The private part changed outside updateDb (loaded or merged from the server): show it. */
export function privateLayerChanged() {
  overlaid = null;
  listeners.forEach((fn) => fn());
}
/** The private part in use now, or null outside a cloud chamber (or before it is attached). */
export function privatePart(): PrivatePart | null {
  return cloud && layer ? layer.get() : null;
}
/** True when items marked private really stay out of the chamber's shared copy (a cloud chamber with the layer on). */
export function privateActive(): boolean {
  return !!cloud && !!layer;
}
/** True when the private store has been reached (so private items are on the server, not only this device). */
export function privateReady(): boolean {
  return !!cloud && !!layer && layer.ready();
}
function withPrivate(shared: Db): Db {
  if (!layer) return shared;
  const [priv, base] = [layer.get(), layer.base()];
  if (overlaid && overlaid.shared === shared && overlaid.priv === priv && overlaid.base === base) return overlaid.db;
  const db = overlayPrivate(shared, priv, base, layer.seen?.());
  overlaid = { shared, priv, base, db };
  return db;
}

export function enterCloud(db: Db, onLocalChange: (db: Db) => void) {
  cloud = { db, onLocalChange };
  listeners.forEach((fn) => fn());
}
/** A newer copy arrived from the server (or a merge finished): show it without pushing it back. */
export function applyRemote(db: Db) {
  if (!cloud) return;
  cloud.db = db;
  listeners.forEach((fn) => fn());
}
export function leaveCloud() {
  cloud = null;
  clearCloudCopy();
  listeners.forEach((fn) => fn());
}

// ── The chamber's copy saved on this device (what is in it: lib/cloud/sync.ts) ─
const CLOUD_CACHE = 'lb.cloud.cache.v1';
/** Set while that copy is in IndexedDB, because it does not fit in the ordinary storage (about 5 million characters for everything). */
const CLOUD_BIG = 'lb.cloud.big.v1';
let big: ReturnType<typeof createStore> | null = null;
const bigStore = () => (big ??= createStore('legal-brain-chamber', 'copy'));

/** The saved copy, when it is in the ordinary storage. */
export function readCloudCopy(): string | null {
  try {
    return window.localStorage.getItem(CLOUD_CACHE);
  } catch {
    return null;
  }
}
export function cloudCopyIsBig(): boolean {
  try {
    return !!window.localStorage.getItem(CLOUD_BIG);
  } catch {
    return false;
  }
}
export async function readBigCloudCopy(): Promise<string | null> {
  try {
    return (await get<string>('copy', bigStore())) ?? null;
  } catch {
    return null;
  }
}
/** Save the chamber's copy as last agreed with the server, in one write. Losing it only means the app cannot open offline. */
export function saveCloudCopy(text: string) {
  try {
    // What the version before this one compared its copy with. Beside this newer copy it would make a page that version
    // left on the phone take a colleague's changes for this person's own, and put old hearing dates back.
    window.localStorage.removeItem('lb.cloud.meta.v1');
    // One that was too big before would only push other things out again.
    if (cloudCopyIsBig() && text.length > 1_000_000) return saveBig(text);
    window.localStorage.setItem(CLOUD_CACHE, text);
    if (cloudCopyIsBig()) clearBig();
  } catch {
    saveBig(text);
  }
}
function saveBig(text: string) {
  try {
    window.localStorage.removeItem(CLOUD_CACHE);
    window.localStorage.setItem(CLOUD_BIG, '1');
    void set('copy', text, bigStore()).catch(() => window.localStorage.removeItem(CLOUD_BIG));
  } catch {
    /* storage unavailable */
  }
}
function clearBig() {
  window.localStorage.removeItem(CLOUD_BIG);
  void del('copy', bigStore()).catch(() => {});
}
/** Remove the saved chamber copy from this device (the one on screen, if any, stays). */
export function clearCloudCopy() {
  try {
    window.localStorage.removeItem(CLOUD_CACHE);
    if (cloudCopyIsBig()) clearBig();
  } catch {
    /* ignore */
  }
}
/**
 * Save something that is nowhere else yet. When this device is full, the chamber's copy makes room for it (it goes to
 * the bigger storage). False when it still could not be saved.
 */
export function keepText(key: string, text: string): boolean {
  try {
    window.localStorage.setItem(key, text);
    return true;
  } catch {
    const copy = readCloudCopy();
    if (!copy) return false;
    saveBig(copy);
    try {
      window.localStorage.setItem(key, text);
      return true;
    } catch {
      return false;
    }
  }
}

interface Saved {
  v: 1;
  mode: 'mine';
  savedAt: string;
  db: Db;
}

const listeners = new Set<() => void>();
let cache: { raw: string | null; db: Db } | null = null;

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

function readRaw(): string | null {
  if (!hasStorage()) return null;
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function isDb(x: unknown): x is Db {
  const d = x as Db;
  return !!d && Array.isArray(d.cases) && Array.isArray(d.clients) && Array.isArray(d.courts) && !!d.chamber;
}

/**
 * Older saves lack collections added later — fill them so reads never crash.
 * Courts are reference data shipped with the app: a court this release knows is taken from the release (so a
 * corrected name or link reaches old saves), courts added in a later release are appended. The key statutes are
 * reference data too, never edited on the device: this release's list, so laws added later reach old saves.
 */
function upgrade(saved: Db): Db {
  // Saves from older releases also carried sample judgments and news, which are no longer part of the app.
  const db = { ...saved } as Db & { judgments?: unknown; news?: unknown };
  delete db.judgments;
  delete db.news;
  const have = db.courts ?? [];
  return {
    ...db,
    courts: [...have.map((c) => courts.find((sc) => sc.id === c.id) ?? c), ...courts.filter((sc) => !have.some((c) => c.id === sc.id))],
    statutes: [...statutes, ...(db.statutes ?? []).filter((s) => !statutes.some((x) => x.id === s.id))],
    // Built-in templates are read-only, so this release's list replaces the saved copy (new ones reach old saves).
    templates: [...templates, ...(db.templates ?? []).filter((t) => !templates.some((x) => x.id === t.id))],
    me: db.me ?? { ...DEVICE_ME },
    chamber: { ...db.chamber, members: db.chamber.members ?? [{ ...DEVICE_ME }] },
    causeList: db.causeList ?? [],
    diary: db.diary ?? [],
    notifications: db.notifications ?? [],
    books: db.books ?? [],
    docs: db.docs ?? [],
    fees: db.fees ?? [],
    tasks: db.tasks ?? [],
    deadlines: db.deadlines ?? [],
    precedents: db.precedents ?? [],
    expenses: db.expenses ?? [],
    settings: db.settings ?? [],
    userTemplates: db.userTemplates ?? [],
  };
}

/** What a backup file must be before it may replace anything: proper lists of proper records. Lists added later may be missing. */
function wholeBackup(db: Db): boolean {
  const record = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x);
  const lists = Object.entries(newPractice()).filter(([, v]) => Array.isArray(v)).map(([k]) => (db as unknown as Record<string, unknown>)[k]);
  const text = (x: unknown) => typeof x === 'string';
  return (
    record(db.chamber) &&
    lists.every((l) => l === undefined || (Array.isArray(l) && l.every(record))) &&
    [db.me, ...(db.chamber.members ?? [])].every((m) => m === undefined || (record(m) && text(m.id))) &&
    db.cases.every((c) => text(c.id) && text(c.title) && (c.hearings === undefined || (Array.isArray(c.hearings) && c.hearings.every(record))))
  );
}

/** When this device's own practice was last changed; null when there is none that can be read. */
export function deviceSavedAt(): string | null {
  try {
    return (JSON.parse(readRaw() ?? 'null') as Saved | null)?.savedAt ?? null;
  } catch {
    return null;
  }
}
/** Remove this device's own practice (a copy of what is in an account now). */
export function dropDevicePractice() {
  window.localStorage.removeItem(KEY);
  cache = null;
  listeners.forEach((fn) => fn());
}

const DAMAGED = `${KEY}.damaged.`;
const damagedKeys = () => Object.keys(window.localStorage).filter((k) => k.startsWith(DAMAGED));
/** This device's saved practice when it cannot be read, as it was found. Kept until the person removes it. */
export function damagedSave(): string | null {
  try {
    const old = damagedKeys().map((k) => window.localStorage.getItem(k)!);
    if (devicePractice() === null) old.push(readRaw()!);
    return old.length ? old.join('\n\n') : null;
  } catch {
    return null;
  }
}
export function dropDamagedSave() {
  damagedKeys().forEach((k) => window.localStorage.removeItem(k));
  if (devicePractice() === null) window.localStorage.removeItem(KEY);
}

/**
 * The practice saved only in this browser, also while a chamber is open on top of it: undefined when there is none,
 * null when it is there but cannot be read.
 */
export function devicePractice(): Db | null | undefined {
  const raw = readRaw();
  if (!raw) return undefined;
  try {
    const { db } = JSON.parse(raw) as Saved;
    return isDb(db) ? upgrade(db) : null;
  } catch {
    return null;
  }
}

export function getMode(): Mode {
  if (cloud) return 'cloud';
  const raw = readRaw();
  if (!raw) return 'new';
  try {
    return isDb((JSON.parse(raw) as Saved).db) ? 'mine' : 'new';
  } catch {
    return 'new';
  }
}

export function getDb(): Db {
  if (cloud) return withPrivate(cloud.db);
  const raw = readRaw();
  if (!raw) return emptyPractice();
  if (cache && cache.raw === raw) return cache.db;
  try {
    const parsed = JSON.parse(raw) as Saved;
    if (!isDb(parsed.db)) return emptyPractice();
    const db = upgrade(parsed.db);
    cache = { raw, db };
    return db;
  } catch {
    return emptyPractice();
  }
}

function save(db: Db) {
  if (cloud) {
    cloud.db = db;
    listeners.forEach((fn) => fn());
    cloud.onLocalChange(db);
    return;
  }
  const old = readRaw();
  // A save that cannot be read may still be mostly there: it is put aside, never written over.
  if (old && cache?.raw !== old && devicePractice() === null && !keepText(DAMAGED + Date.now(), old))
    throw new Error('The practice saved on this device cannot be read, and there is no room to keep it. Download it from the notice at the top of the page and remove it there, then try again.');
  const raw = JSON.stringify({ v: 1, mode: 'mine', savedAt: new Date().toISOString(), db } satisfies Saved);
  if (hasStorage() && !keepText(KEY, raw)) throw new Error('This device is out of storage space for Wakeel Pro. Export a backup and remove old files.');
  cache = { raw, db };
  listeners.forEach((fn) => fn());
}

/**
 * The chamber's shared copy only (what is synced to the chamber), without this person's private items.
 * Outside a cloud chamber it is the same as getDb().
 */
export function getSharedDb(): Db {
  return cloud ? cloud.db : getDb();
}

/** Save a practice as the person sees it: in a cloud chamber with the private layer, private items go to their store. */
function saveSplit(next: Db) {
  if (cloud && layer) {
    const opts = { meId: layer.meId, booksPrivate: layer.ready(), feesPrivate: cloud.db.me.role !== 'senior', seen: layer.seen?.() };
    const { shared, priv } = splitPrivate(next, opts, { shared: cloud.db, priv: layer.get() });
    layer.set(priv);
    overlaid = null;
    save(shared);
    return;
  }
  save(next);
}

/** Apply an edit to a copy of the current data and save it. The callback may mutate its argument. */
export function updateDb(fn: (db: Db) => void | Db): Db {
  const draft = structuredClone(getDb());
  const next = fn(draft) ?? draft;
  saveSplit(next);
  return next;
}

/**
 * Remove every case, client, diary entry, fee, task and file record; the reference library stays.
 * On this device it is a brand-new empty practice; in a cloud chamber the chamber and its members stay.
 */
export function startFresh() {
  const base = getDb();
  if (cloud && layer) layer.set(emptyPrivate());
  save(cloud ? { ...newPractice(), chamber: base.chamber, me: base.me, settings: base.settings } : newPractice());
  if (!cloud) dropDeviceDrafts();
}

/** What was typed on the Drafting pages of the device's own practice (components/drafting/keptDraft.ts). */
function dropDeviceDrafts() {
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith('lb.draft.v1.')) window.localStorage.removeItem(k);
  } catch {
    /* storage unavailable: nothing was kept */
  }
}

export function exportBackup(): string {
  return JSON.stringify({ v: 1, mode: 'mine', savedAt: new Date().toISOString(), db: getDb() } satisfies Saved, null, 2);
}

export function importBackup(json: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('That file is not a Wakeel Pro backup.');
  }
  const db = (parsed as Saved)?.db;
  if (!isDb(db)) throw new Error('That file is not a Wakeel Pro backup.');
  if (!wholeBackup(db)) throw new Error('This backup file is damaged and cannot be restored. Nothing on this device was changed.');
  saveSplit(upgrade({ ...db, cases: db.cases.map((c) => ({ ...c, hearings: c.hearings ?? [], assignedTo: c.assignedTo ?? [] })) }));
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      fn();
    }
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}

let n = 0;
export function uid(prefix: string): string {
  n += 1;
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${n}`;
}
