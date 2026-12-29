/**
 * Cloud sync engine: keeps this device's copy of the chamber in step with Supabase.
 *
 * - On start it shows the cached copy at once (instant, works offline), then loads the server copy.
 * - Local edits are pushed ~700 ms after the last change, half by half ("data" for everyone,
 *   "billing" for seniors only), with optimistic versioning. On a version conflict it fetches the
 *   latest row, three-way merges (base = last server-agreed copy) and retries.
 * - This device keeps two things, never mixed: the copy last agreed with the server (`lb.cloud.cache.v1`, one write
 *   with its versions), and what was not sent yet, as only the records that differ, beside what they were
 *   (`lb.cloud.unsent.v1.<user>.<chamber>.<tab>`, written at every change). What is on screen is one laid over the
 *   other, so an old copy can never read as "this person deleted the rest", and tabs never overwrite each other.
 * - Offline: unsent work is pushed when the connection returns, also across reloads. A login that cannot be renewed
 *   is offline too, never "signed out" or "removed".
 * - When a session ends before everything was sent (the tab was closed, signed out here or on another device, removed,
 *   or another person signs in), that work waits and is merged and sent when the same person opens the same chamber
 *   again, here or in another tab. Nobody else is ever shown it.
 * - Realtime: other members' saves arrive through postgres_changes and are applied (or merged).
 *
 * Talks to the server only through a small `Backend` interface so tests can inject a fake.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Db, Member, Role } from '../../types';
import { applyRemote, clearCloudCopy, cloudCopyIsBig, DEVICE_ME, devicePractice, deviceSavedAt, enterCloud, getDb, getMode, getSharedDb, keepText, leaveCloud, readBigCloudCopy, readCloudCopy, saveCloudCopy, uid } from '../store';
import { attachPrivate, detachPrivate, forgetSentPrivate, moveOutOfShared, onPrivateClash, privateAtRisk, stampOlderMoves, takeBack } from '../privateData';
import { rowKey, type RowKey } from '../privateSplit';
import { expected, friendlyError, isNetworkError, liveUserId, reportCaught, storedLogin, supabase } from './client';
import { undoForbidden, type UndoneCase } from '../roleGuard';
import { changesOnly, mergeDocs, type DateClash } from './merge';
import { patchFor, same, type HalfPatch } from './patch';
import { BILLING_KEYS, composeDb, DATA_KEYS, splitDb, type Half } from './split';
import { uploadLocalFiles, type BringResult } from './storage';
import type { DocFile } from '../../types';
import { planOf, type Plan } from '../plans';

export type Kind = 'data' | 'billing';
export interface MemberRow {
  user_id: string;
  role: Role;
  name: string;
  email: string;
}
export interface DocRow {
  data: Half;
  version: number;
}

/** Everything the engine needs from the server. */
export interface Backend {
  /** null when nobody is signed in. Throws when the login is there but could not be renewed (offline). */
  userId(): Promise<string | null>;
  loadChamber(chamberId: string): Promise<{ id: string; name: string; plan?: Plan } | null>;
  loadMembers(chamberId: string): Promise<MemberRow[]>;
  /** null when the row is not readable (billing for non-seniors). */
  loadDoc(chamberId: string, kind: Kind): Promise<DocRow | null>;
  /** Only the versions of both halves (null: not readable), so a half this device already has is not downloaded again. */
  loadVersions?(chamberId: string): Promise<Record<Kind, number | null>>;
  /** New version, or -1 when someone else saved since `expected`. */
  saveDoc(chamberId: string, kind: Kind, data: Half, expected: number): Promise<number>;
  /** Same as saveDoc but sends only what changed since `expected` (lib/cloud/patch.ts). Optional: older servers lack it. */
  savePatch?(chamberId: string, kind: Kind, patch: HalfPatch, expected: number): Promise<number>;
  /** Call `fn` when a half of this chamber changes on the server. Returns an unsubscribe. */
  listen(chamberId: string, fn: (kind: Kind, version: number) => void): () => void;
}

function check<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data;
}

export function supabaseBackend(sb: SupabaseClient): Backend {
  const table = (k: Kind) => (k === 'data' ? 'chamber_data' : 'chamber_billing');
  return {
    userId: liveUserId,
    async loadChamber(id) {
      // '*' so this keeps working on a server that hasn't got the plan column yet
      const row = check(await sb.from('chambers').select('*').eq('id', id).maybeSingle()) as { id: string; name: string; plan?: string } | null;
      return row ? { id: row.id, name: row.name, plan: planOf(row) } : null;
    },
    async loadMembers(id) {
      return (check(await sb.from('members').select('user_id,role,name,email').eq('chamber_id', id).order('joined_at')) ?? []) as MemberRow[];
    },
    async loadDoc(id, kind) {
      const row = check(await sb.from(table(kind)).select('data,version').eq('chamber_id', id).maybeSingle()) as { data: Half; version: number } | null;
      return row ? { data: row.data ?? {}, version: Number(row.version) } : null;
    },
    async loadVersions(id) {
      const [data, billing] = await Promise.all(
        (['data', 'billing'] as Kind[]).map(async (k) => {
          const row = check(await sb.from(table(k)).select('version').eq('chamber_id', id).maybeSingle()) as { version: number } | null;
          return row ? Number(row.version) : null;
        }),
      );
      return { data, billing };
    },
    async saveDoc(id, kind, data, expected) {
      const v = check(await sb.rpc('save_chamber_doc', { p_chamber: id, p_kind: kind, p_data: data, p_expected: expected }));
      return Number(v);
    },
    async savePatch(id, kind, patch, expected) {
      const v = check(await sb.rpc('save_chamber_patch', { p_chamber: id, p_kind: kind, p_patch: patch, p_expected: expected }));
      return Number(v);
    },
    listen(id, fn) {
      const ch = sb.channel(`chamber:${id}`);
      for (const kind of ['data', 'billing'] as Kind[]) {
        ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: table(kind), filter: `chamber_id=eq.${id}` }, (p) =>
          fn(kind, Number((p.new as { version?: number }).version ?? 0)),
        );
      }
      ch.subscribe();
      return () => {
        void sb.removeChannel(ch);
      };
    },
  };
}

// ── Status store ─────────────────────────────────────────────────────────────
/** A case the person has to look at: something they did there was undone ('role', 'gone'), or two people gave it different next dates. */
export type CaseNote = UndoneCase | ({ why: 'dates' } & DateClash);
export type SyncStatus = 'off' | 'loading' | 'saved' | 'saving' | 'offline' | 'error';
export interface SyncState {
  status: SyncStatus;
  /** Last error, in words a lawyer can act on ('' when none). */
  error: string;
  chamberId: string | null;
  /** True when the server says this user is no longer a member of the chamber. */
  removed: boolean;
  /** Parts of the data, other than cases, whose edits were undone because this role may not change them (cleared when dismissed). */
  undone: string[];
  /** Cases to look at, until the person has read the notice (kept on this device when the app is closed). */
  cases: CaseNote[];
  /** This device is full: what was not sent yet is only on this page, and gone when it closes. */
  atRisk: boolean;
}
export const SYNC_OFF: SyncState = { status: 'off', error: '', chamberId: null, removed: false, undone: [], cases: [], atRisk: false };
let state: SyncState = SYNC_OFF;
const syncListeners = new Set<() => void>();
function setState(p: Partial<SyncState>) {
  state = { ...state, ...p };
  syncListeners.forEach((fn) => fn());
}
export function getSyncStatus(): SyncState {
  return state;
}
export function subscribeSync(fn: () => void): () => void {
  syncListeners.add(fn);
  return () => {
    syncListeners.delete(fn);
  };
}

// ── Engine ───────────────────────────────────────────────────────────────────
export const DEBOUNCE_MS = 700;
const MAX_TRIES = 5;

type Base = { data: Half; billing: Half | null };
/** The copy last agreed with the server, as saved on this device. */
interface SavedCopy {
  chamber: Db['chamber'];
  me: Member;
  base: Base;
  versions: { data: number; billing: number };
  /** Notices about cases not read yet. */
  notes: CaseNote[];
}

let injected: Backend | null = null;
/** Tests: use a fake server. Pass null to go back to Supabase. */
export function setBackend(b: Backend | null) {
  injected = b;
}
function backend(): Backend {
  return injected ?? supabaseBackend(supabase());
}

/** False once the server has said it has no save_chamber_patch (supabase/patch-saves.sql not run yet). */
let patchesWork = true;
/** False once the server has refused the "client reminded" mark from someone who may not edit cases (supabase/stage1-2026-12.sql not run yet). */
let marksWork = true;
/** Tests: forget what the server did not support. */
export function resetPatchSupport() {
  patchesWork = true;
  marksWork = true;
}
/** The server's role check (supabase/role-guard.sql) on the list of cases. */
const isCasesRefused = (e: unknown) => /may not change "cases"/.test(String((e as { message?: string } | null)?.message ?? ''));
/** PostgREST: "Could not find the function … in the schema cache". */
const isMissingFunction = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null;
  return x?.code === 'PGRST202' || /could not find the function/i.test(String(x?.message ?? ''));
};

/** Save one half: only what changed when the server supports it, else the whole half. Same answers as saveDoc. */
async function saveHalf(cur: Session, kind: Kind, sent: Half): Promise<number> {
  const patch = patchesWork && cur.be.savePatch ? patchFor(cur.base[kind], sent) : null;
  if (patch && cur.be.savePatch) {
    try {
      return await cur.be.savePatch(cur.chamberId, kind, patch, cur.versions[kind]);
    } catch (e) {
      if (!isMissingFunction(e)) throw e;
      patchesWork = false;
    }
  }
  return cur.be.saveDoc(cur.chamberId, kind, sent, cur.versions[kind]);
}

/** A server half with every collection present (a new chamber starts as {}). */
function norm(kind: Kind, h: Half | null | undefined): Half {
  const out: Half = {};
  for (const k of kind === 'data' ? DATA_KEYS : BILLING_KEYS) out[k] = Array.isArray(h?.[k]) ? (h![k] as unknown[]) : [];
  return out;
}

interface Session {
  chamberId: string;
  /** Whose session this is ('' until known). */
  userId: string;
  be: Backend;
  chamber: { id: string; name: string; plan?: Plan };
  members: MemberRow[];
  me: Member | null;
  base: Base;
  versions: { data: number; billing: number };
  /** Names this tab's own unsent work on the device. */
  tab: string;
  /** Copies given to the server that it has not answered yet (the last few). */
  sent: { data: Half[]; billing: Half[] };
  /** The server has answered at least once. */
  loaded: boolean;
  /** `base` is the copy last agreed with the server (from the server, or saved on this device by an earlier visit). */
  known: boolean;
  /** Put-aside work merged into the copy on screen but not yet safe as this tab's own (see `dropKept`). */
  kept: string[];
  /** The load under way. */
  pulling: Promise<void> | null;
  pushing: boolean;
  /** The save under way, so signing out can wait for it. */
  inFlight: Promise<void> | null;
  dirty: boolean;
  refreshAfterPush: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  retry: ReturnType<typeof setTimeout> | null;
  backoff: number;
  unlisten: (() => void) | null;
  cleanup: (() => void)[];
  stopped: boolean;
}
let s: Session | null = null;

/** Save the copy last agreed with the server. What was not sent yet is saved beside it (`keepUnsent`), never in it. */
function saveAgreed(cur: Session) {
  if (!cur.known || !cur.me) return;
  const chamber = { id: cur.chamber.id, name: cur.chamber.name, plan: planOf(cur.chamber), members: cur.members.length ? cur.members.map(toMember) : getSharedDb().chamber.members };
  saveCloudCopy(JSON.stringify({ chamber, me: cur.me, ...cur.base.data, ...(cur.base.billing ?? norm('billing', null)), versions: cur.versions, notes: state.cases }));
}
/** The saved copy; `text` when it was in the bigger storage. */
function savedCopy(text = readCloudCopy()): SavedCopy | null {
  try {
    const x = JSON.parse(text ?? 'null') as (Half & { chamber: Db['chamber']; me: Member; versions?: SavedCopy['versions']; notes?: CaseNote[] }) | null;
    if (!x?.chamber?.id || !x.me?.id) return null;
    if (!x.versions) return olderCopy(x as unknown as Db);
    return { chamber: x.chamber, me: x.me, base: { data: norm('data', x), billing: x.me.role === 'senior' ? norm('billing', x) : null }, versions: x.versions, notes: x.notes ?? [] };
  } catch {
    return null;
  }
}

const OLD_BASE = 'lb.cloud.meta.v1';
/**
 * The version before this one saved the copy on screen and, apart from it, the agreed one. Take over what was not sent
 * yet. The two could be out of step, so a record (or a hearing) missing from the screen copy is not taken for deleted;
 * one that is in this person's private part was made private.
 */
function olderCopy(db: Db): SavedCopy | null {
  const old = JSON.parse(window.localStorage.getItem(OLD_BASE) ?? 'null') as { chamberId: string; base?: Base; versions: SavedCopy['versions']; cases?: CaseNote[] } | null;
  window.localStorage.removeItem(OLD_BASE);
  if (!old?.base || old.chamberId !== db.chamber.id) return null;
  const copy: SavedCopy = { chamber: db.chamber, me: db.me, base: { data: norm('data', old.base.data), billing: old.base.billing && norm('billing', old.base.billing) }, versions: old.versions, notes: old.cases ?? [] };
  const half = splitDb(db);
  const gone: Partial<Record<RowKey, Set<string>>> = {};
  for (const kind of ['data', 'billing'] as const) {
    for (const k of Object.keys(copy.base[kind] ?? {})) {
      type R = { hearings?: unknown[] };
      const key = (x: unknown) => rowKey(k as RowKey, x as object);
      const mine = new Map(((half[kind][k] ?? []) as R[]).map((x) => [key(x), x]));
      const were = copy.base[kind]![k] as R[];
      const have = new Set(were.map(key));
      gone[k as RowKey] = new Set([...have].filter((id) => !mine.has(id)));
      half[kind][k] = [...were.map((b) => (mine.has(key(b)) && (mine.get(key(b))!.hearings?.length ?? 0) >= (b.hearings?.length ?? 0) ? mine.get(key(b))! : b)), ...[...mine.values()].filter((x) => !have.has(key(x)))];
    }
  }
  stampOlderMoves(db.me.id, db.chamber.id, gone);
  putAside({ ...db, ...half.data, ...half.billing } as Db, copy.base, uid('u'));
  saveCloudCopy(JSON.stringify({ chamber: copy.chamber, me: copy.me, ...copy.base.data, ...(copy.base.billing ?? norm('billing', null)), versions: copy.versions, notes: copy.notes }));
  return copy;
}

/** Add to the cases to look at; a newer notice of the same kind about a case replaces the older one. */
function tell(notes: CaseNote[]) {
  if (!notes.length) return;
  const has = (n: CaseNote) => notes.some((x) => x.id === n.id && x.why === n.why);
  setState({ cases: [...state.cases.filter((n) => !has(n)), ...notes] });
}
/** `mergeDocs`, telling the person about the cases that were given two different next dates. */
function mergeAndTell(base: Half, local: Half, remote: Half): Half {
  const clashes: DateClash[] = [];
  const out = mergeDocs(base, local, remote, clashes) as Half;
  tellClashes(clashes);
  return out;
}
/**
 * What this device's half is compared with: the copy last agreed, or one it sent when `remote` shows that it did
 * arrive and only the answer was lost (else a correction made since would count as a second hearing or payment).
 */
const agreed = (cur: Session, kind: Kind, remote: Half): Half => (cur.sent[kind].some((x) => same(x, remote)) ? remote : (cur.base[kind] ?? {}));
const tellClashes = (c: DateClash[]) => tell(c.map((x) => ({ ...x, why: 'dates' })));
onPrivateClash(tellClashes);

// ── Work not sent yet ────────────────────────────────────────────────────────
const UNSENT = 'lb.cloud.unsent.v1.';
type Changes = ReturnType<typeof changesOnly>;
interface Unsent {
  /** The chamber's name, to tell the person which one. */
  chamber: string;
  savedAt: string;
  data: Changes;
  billing: Changes;
}

/** What `db` holds that the server never got: only the records that differ. null when it has everything. */
function unsentOf(db: Db, base: Base): Pick<Unsent, 'data' | 'billing'> | null {
  const half = splitDb(db);
  const data = changesOnly(norm('data', base.data), norm('data', half.data));
  const billing = db.me.role === 'senior' && base.billing ? changesOnly(norm('billing', base.billing), norm('billing', half.billing)) : null;
  return data || billing ? { data, billing } : null;
}

/** Save what `db` holds that was not sent yet, for the person and chamber it belongs to. False when it did not fit. */
function putAside(db: Db, base: Base, tab: string): boolean {
  const key = `${UNSENT}${db.me.id}.${db.chamber.id}.${tab}`;
  const u = unsentOf(db, base);
  if (u) return keepText(key, JSON.stringify({ chamber: db.chamber.name, savedAt: new Date().toISOString(), ...u } satisfies Unsent));
  dropUnsent(key);
  return true;
}
/** Save this tab's unsent work, at every change on either side of the comparison. */
function keepUnsent(cur: Session) {
  if (!cur.known || !cur.me || getMode() !== 'cloud') return;
  const safe = putAside(getSharedDb(), cur.base, cur.tab);
  if (safe) dropKept(cur);
  if (state.atRisk !== !safe) setState({ atRisk: !safe, ...(state.status === 'offline' && { error: safe ? OFFLINE : FULL }) });
}

const TAB = 'lb.tab.';
/** Tell the browser that this tab is open. It takes the note back by itself however the tab ends. */
function markOpen(cur: Session) {
  if (typeof navigator === 'undefined' || !navigator.locks) return;
  void navigator.locks.request(TAB + cur.tab, () => new Promise<void>((done) => cur.cleanup.push(done))).catch(() => {});
}
/** The tabs that are open now: their unsent work is theirs to send. (Browsers without this knowledge: none.) */
async function openTabs(): Promise<Set<string>> {
  try {
    const { held } = await navigator.locks.query();
    return new Set((held ?? []).map((l) => l.name?.slice(TAB.length) ?? ''));
  } catch {
    return new Set();
  }
}
/** This person's unsent work from tabs and visits that ended. */
const leftOver = (cur: Session, userId: string, openNow: Set<string>) =>
  readUnsent(userId, cur.chamberId).filter((u) => u.tab !== cur.tab && !openNow.has(u.tab) && !cur.kept.includes(u.key));

/** Put-aside work, oldest first; all of it, or only this person's (in this chamber). */
function readUnsent(userId?: string, chamberId?: string): (Unsent & { key: string; chamberId: string; tab: string })[] {
  const out: ReturnType<typeof readUnsent> = [];
  try {
    const prefix = UNSENT + (userId ? `${userId}.` : '') + (userId && chamberId ? `${chamberId}.` : '');
    for (const key of Object.keys(window.localStorage).filter((k) => k.startsWith(prefix))) {
      try {
        out.push({ ...(JSON.parse(window.localStorage.getItem(key)!) as Unsent), key, chamberId: key.split('.').at(-2)!, tab: key.split('.').at(-1)! });
      } catch {
        /* unreadable: leave it, and still send the others */
      }
    }
  } catch {
    /* storage unavailable */
  }
  return out.sort((a, b) => String(a.savedAt).localeCompare(String(b.savedAt)));
}

/** Unsent work waiting on this device for its owner to sign in again (or only `userId`'s). */
export function keptUnsent(userId?: string): { key: string; chamberId: string; chamber: string }[] {
  return readUnsent(userId).map((u) => ({ key: u.key, chamberId: u.chamberId, chamber: u.chamber }));
}

/** The person chose to remove put-aside work that can never be sent (they are not in that chamber any more). */
export function dropUnsent(key: string) {
  try {
    if (key.startsWith(UNSENT)) window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}
/** That work as a file a person can keep. */
export function unsentText(key: string): string {
  return JSON.stringify(readUnsent().find((u) => u.key === key) ?? {}, null, 2);
}

/** The documents in everything on this device that is about a chamber: the saved copy and unsent work, whoever's. */
export function savedDocs(): DocFile[] {
  return [...(getMode() === 'cloud' ? getDb().docs : ((savedCopy()?.base.data.docs ?? []) as DocFile[])), ...readUnsent().flatMap((u) => (u.data?.local.docs ?? []) as DocFile[])];
}

/** The put-aside work is safe as this tab's own, or on the server: the separate copies can go. */
function dropKept(cur: Session) {
  try {
    for (const key of cur.kept) window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
  cur.kept = [];
}

const isSenior = () => s?.me?.role === 'senior';

const OFFLINE = 'Offline — changes kept on this device';
const FULL = 'This device is full and could not keep your latest changes. Stay on this page until they are saved.';

/** Show a new copy built from the two halves (without pushing it back). */
function show(data: Half, billing: Half | null) {
  if (!s || !s.me) return;
  const db = composeDb({
    chamber: { id: s.chamber.id, name: s.chamber.name, plan: planOf(s.chamber), members: s.members.map(toMember) },
    me: s.me,
    data,
    billing,
  });
  // This person's private items (lib/privateData.ts) are laid over the shared copy by the store.
  attachPrivate(s.me.id, s.chamber.id);
  if (getMode() === 'cloud') applyRemote(db);
  else enterCloud(db, onLocalChange);
}

const toMember = (m: MemberRow): Member => ({ id: m.user_id, name: m.name, email: m.email, role: m.role });

/** The shared copy only: private items never reach the chamber rows. */
function localHalves(): { data: Half; billing: Half | null } {
  const { data, billing } = splitDb(getSharedDb());
  return { data, billing: isSenior() ? billing : (s?.base.billing ?? null) };
}

function hasLocalChanges(): boolean {
  if (!s || !s.known || getMode() !== 'cloud') return false;
  const l = localHalves();
  return !same(l.data, s.base.data) || (isSenior() && !same(l.billing, s.base.billing));
}

function onLocalChange() {
  if (!s) return;
  keepUnsent(s);
  // Pending edits are "Saving…" from the first keystroke, not only once the debounce fires.
  if (state.status === 'saved') setState({ status: 'saving' });
  schedulePush();
}

function schedulePush(delay = DEBOUNCE_MS) {
  if (!s || s.stopped) return;
  if (s.timer) clearTimeout(s.timer);
  s.timer = setTimeout(() => {
    if (s) s.timer = null;
    void push();
  }, delay);
}

function scheduleRetry() {
  if (!s || s.stopped) return;
  if (s.retry) clearTimeout(s.retry);
  const cur = s;
  const wait = cur.backoff;
  const next = (cur.backoff = Math.min(cur.backoff * 2, 60_000));
  const refused = state.status === 'error';
  cur.retry = setTimeout(() => {
    if (s !== cur) return;
    cur.retry = null;
    if (cur.loaded && !refused) return void push();
    // A save the server refused: this person's role may have changed, or they were removed, and only a load tells.
    void pull().then(() => {
      if (refused) cur.backoff = next;
    });
  }, wait);
}

function fail(e: unknown) {
  if (!s) return;
  if (isNetworkError(e)) setState({ status: 'offline', error: state.atRisk ? FULL : OFFLINE });
  else {
    setState({ status: 'error', error: friendlyError(e) });
    reportCaught(e);
  }
  scheduleRetry();
}

/**
 * Load chamber, members and both halves from the server and reconcile with this device:
 * unsynced local edits (local ≠ last agreed base) are merged on top of the server copy.
 * One at a time: asking again while a load is under way waits for that one.
 */
function pull(): Promise<void> {
  const cur = s;
  if (!cur || cur.stopped) return Promise.resolve();
  if (cur.pushing) {
    cur.refreshAfterPush = true;
    return Promise.resolve();
  }
  if (!cur.pulling) {
    const run = pullNow(cur).then((again) => {
      cur.pulling = null;
      if (again && s === cur) void pull();
    });
    cur.pulling = run;
  }
  return cur.pulling;
}

/** True when part of the answer was older than what this device has by now, so the newest is still to be asked for. */
async function pullNow(cur: Session): Promise<boolean> {
  try {
    const asked = { ...cur.versions };
    const me = await cur.be.userId();
    // The halves are the big part. Once this device has them, first ask whether they changed.
    const ask = cur.loaded && cur.me?.id === me && cur.be.loadVersions;
    const load = (kind: Kind) => cur.be.loadDoc(cur.chamberId, kind);
    const [chamber, members, first, now] = await Promise.all([
      cur.be.loadChamber(cur.chamberId),
      cur.be.loadMembers(cur.chamberId),
      ask ? null : load('data'),
      ask ? cur.be.loadVersions!(cur.chamberId) : null,
    ]);
    const mine = members.find((m) => m.user_id === me);
    if (s !== cur || cur.stopped) return false;
    if (!me) throw expected('You are signed out. Log in again — your changes are kept on this device.');
    if (!mine) {
      // The server also answers "nothing" while a login is being renewed. Only a second look, with a login that
      // certainly works, means the person was really removed.
      const again = (await cur.be.userId()) === me ? await cur.be.loadMembers(cur.chamberId) : null;
      if (s !== cur || cur.stopped) return false;
      if (!again || again.some((m) => m.user_id === me)) throw new TypeError('Failed to fetch');
      setState({ status: 'error', error: 'You are not a member of this chamber any more.', removed: true });
      return false;
    }
    const senior = mine.role === 'senior';
    const haveData = !!now && now.data === cur.versions.data;
    const haveBilling = !!now && !!cur.base.billing && now.billing === cur.versions.billing;
    const dataRow = haveData ? null : (first ?? (await load('data')));
    if (!chamber || !(haveData || dataRow)) throw expected('This chamber could not be opened just now. Will try again shortly.');
    const billingRow = senior && !haveBilling ? await load('billing') : null;
    // Every chamber has this row, so "nothing" is a login that ran out meanwhile, never "no fees".
    if (senior && !haveBilling && !billingRow) throw expected('This chamber could not be opened just now. Will try again shortly.');
    const openNow = await openTabs();
    if (s !== cur || cur.stopped) return false;
    if (cur.pushing) {
      cur.refreshAfterPush = true; // something was typed meanwhile and is on its way: look again after it
      return false;
    }
    // An answer older than what a save or a live update has brought since is no news.
    const news = (kind: Kind, row: DocRow | null) => (row && !(cur.versions[kind] !== asked[kind] && row.version < cur.versions[kind]) ? { half: norm(kind, row.data), version: row.version } : null);
    const [newData, newBilling] = [news('data', dataRow), news('billing', billingRow)];

    // What this device has that the server hasn't seen yet.
    const shown = getMode() === 'cloud' && cur.known ? getSharedDb() : null;
    const local = shown && shown.me.id === me ? splitDb(shown) : null;
    if (shown && !local) putAside(shown, cur.base, cur.tab); // someone else's copy: it waits for them

    const left = leftOver(cur, me, openNow);
    const lookedSame = local && !newData && !newBilling && !left.length && same(chamber, cur.chamber) && same(members, cur.members);
    cur.userId = me;
    cur.loaded = true;
    cur.known = true;
    cur.backoff = 2000;
    if (!lookedSame) {
      if (!senior) {
        // Fees entered while still a senior and never sent: the server takes them no more, and the person is told.
        const lost = [local && shown ? unsentOf(shown, cur.base)?.billing : null, ...left.map((u) => u.billing)].flatMap((b) => Object.keys(b?.local ?? {}));
        if (lost.length) setState({ undone: [...new Set([...state.undone, ...lost])] });
      }
      cur.chamber = chamber;
      cur.members = members;
      cur.me = toMember(mine);
      let data = local?.data ?? cur.base.data;
      if (newData) data = local ? mergeAndTell(agreed(cur, 'data', newData.half), local.data, newData.half) : newData.half;
      const held = senior && (haveBilling || (billingRow && !newBilling)) ? cur.base.billing : null;
      let billing = held && (local?.billing ?? held);
      if (newBilling) billing = local && cur.base.billing ? mergeAndTell(agreed(cur, 'billing', newBilling.half), local.billing, newBilling.half) : newBilling.half;
      // This person's work from a visit that ended before it was sent.
      for (const u of left) {
        if (u.data) data = mergeAndTell(u.data.base as Half, u.data.local as Half, data);
        if (u.billing && billing) billing = mergeDocs(u.billing.base, u.billing.local, billing) as Half;
        cur.kept.push(u.key);
      }
      cur.base = { data: newData?.half ?? cur.base.data, billing: newBilling?.half ?? held };
      cur.versions = { data: newData?.version ?? cur.versions.data, billing: newBilling?.version ?? (held ? cur.versions.billing : 0) };
      show(data, billing);
      saveAgreed(cur);
      keepUnsent(cur);
      moveOutOfShared();
    }
    if (hasLocalChanges()) {
      setState({ status: 'saving', error: '' });
      schedulePush(0);
    } else setState({ status: 'saved', error: '', removed: false });
    return (!!dataRow && !newData) || (!!billingRow && !newBilling);
  } catch (e) {
    if (s === cur) fail(e);
    return false;
  }
}

/** Records this person moved from their private part that are in neither of the other two lists. */
function onlyIn(k: string, rows: unknown, kept: unknown, base: unknown) {
  type R = { id: string; sharedAt?: string };
  const list = (x: unknown) => (Array.isArray(x) ? (x as R[]) : []);
  const have = new Set([...list(kept), ...list(base)].map((x) => rowKey(k as RowKey, x)));
  return list(rows).filter((x) => x.sharedAt && !have.has(rowKey(k as RowKey, x)));
}

/** Save now. While a save is under way, resolves when that one is done (the newer edits follow in the next). */
function push(): Promise<void> {
  const cur = s;
  if (!cur || cur.stopped) return Promise.resolve();
  if (!cur.loaded) return pull();
  if (cur.pushing) {
    cur.dirty = true;
    return cur.inFlight ?? Promise.resolve();
  }
  const run = pushNow(cur).finally(() => {
    if (cur.inFlight === run) cur.inFlight = null;
  });
  cur.inFlight = run;
  return run;
}

/** Push the halves that differ from the last agreed copy; merge and retry on conflict. */
async function pushNow(cur: Session): Promise<void> {
  if (!hasLocalChanges()) {
    if (state.status !== 'saved') setState({ status: 'saved', error: '' });
    return;
  }
  cur.pushing = true;
  setState({ status: 'saving', error: '' });
  try {
    for (let attempt = 0; ; attempt++) {
      if (attempt >= MAX_TRIES) throw new Error('Could not save after several tries — someone else is editing a lot. Will try again shortly.');
      const local = localHalves();
      // The server refuses edits a role may not make; undo them here first so the rest of the save goes through.
      if (cur.me && cur.me.role !== 'senior') {
        const { data, undone, cases } = undoForbidden(cur.me.role, cur.base.data, local.data, cur.me.id, marksWork);
        if (undone.length) {
          // Something private that was just shared has no other copy: it goes back to its owner.
          const back = undone.map((k) => [k, onlyIn(k, local.data[k], data[k], cur.base.data[k])] as const).filter(([, rows]) => rows.length);
          local.data = data as Half;
          show(local.data, local.billing);
          setState({ undone: [...new Set([...state.undone, ...undone.filter((k) => k !== 'cases')])] });
          const mine = new Set(back.flatMap(([k, rows]) => (k === 'cases' ? rows.map((x) => x.id) : [])));
          tell(cases.map((n) => (mine.has(n.id) ? { ...n, why: 'role' } : n)));
          if (back.length) takeBack(Object.fromEntries(back) as Partial<Record<RowKey, object[]>>);
          saveAgreed(cur);
          keepUnsent(cur);
          if (back.length) continue;
        }
      }
      const kinds: Kind[] = [];
      if (!same(local.data, cur.base.data)) kinds.push('data');
      if (isSenior() && local.billing && !same(local.billing, cur.base.billing)) kinds.push('billing');
      if (kinds.length === 0) break;
      let conflict = false;
      for (const kind of kinds) {
        const sent = local[kind] as Half;
        let v: number;
        try {
          if (!cur.sent[kind].some((x) => same(x, sent))) cur.sent[kind] = [...cur.sent[kind].slice(-9), sent];
          v = await saveHalf(cur, kind, sent);
        } catch (e) {
          // The server of today takes no "client reminded" mark from a clerk: send the rest without it.
          const marked = kind === 'data' && marksWork && isCasesRefused(e) && cur.me && undoForbidden(cur.me.role, cur.base.data, sent, cur.me.id, false).undone.length > 0;
          if (!marked || s !== cur || cur.stopped) throw e;
          marksWork = false;
          conflict = true;
          break;
        }
        if (s !== cur || cur.stopped) return;
        if (v !== -1) {
          cur.sent[kind] = [];
          cur.base[kind] = sent;
          cur.versions[kind] = v;
          saveAgreed(cur);
          keepUnsent(cur);
          continue;
        }
        conflict = true;
        const row = await cur.be.loadDoc(cur.chamberId, kind);
        if (s !== cur || cur.stopped) return;
        if (!row) throw expected('This chamber is no longer available.');
        // Merge against what is on screen *now* (edits made while we were waiting included).
        const now = localHalves();
        const remote = norm(kind, row.data);
        const merged = mergeAndTell(agreed(cur, kind, remote), now[kind] ?? {}, remote);
        cur.sent[kind] = [];
        cur.base[kind] = remote;
        cur.versions[kind] = row.version;
        show(kind === 'data' ? merged : now.data, kind === 'billing' ? merged : now.billing);
        saveAgreed(cur);
        keepUnsent(cur);
        moveOutOfShared(); // a colleague's edit can bring back a case made private here
      }
      if (!conflict) break;
    }
    cur.backoff = 2000;
    setState({ status: hasLocalChanges() ? 'saving' : 'saved', error: '' });
  } catch (e) {
    if (s === cur) fail(e);
  } finally {
    cur.pushing = false;
  }
  if (s !== cur || cur.stopped) return;
  if (cur.refreshAfterPush) {
    cur.refreshAfterPush = false;
    void pull();
  } else if (cur.dirty || (state.status === 'saving' && hasLocalChanges())) {
    cur.dirty = false;
    schedulePush();
  }
}

async function onRemote(kind: Kind, version: number) {
  const cur = s;
  if (!cur || cur.stopped || !cur.loaded) return;
  if (version <= cur.versions[kind]) return;
  if (kind === 'billing' && !isSenior()) return;
  if (cur.pushing) {
    cur.refreshAfterPush = true;
    return;
  }
  try {
    const row = await cur.be.loadDoc(cur.chamberId, kind);
    if (s !== cur || cur.stopped || !row || row.version <= cur.versions[kind]) return;
    if (cur.pushing) {
      cur.refreshAfterPush = true;
      return;
    }
    const now = localHalves();
    const localChanged = !same(now[kind], cur.base[kind]);
    const remote = norm(kind, row.data);
    const next = localChanged ? mergeAndTell(agreed(cur, kind, remote), now[kind] ?? {}, remote) : remote;
    cur.sent[kind] = [];
    cur.base[kind] = remote;
    cur.versions[kind] = row.version;
    show(kind === 'data' ? next : now.data, kind === 'billing' ? next : now.billing);
    saveAgreed(cur);
    keepUnsent(cur);
    moveOutOfShared();
    if (localChanged) schedulePush();
  } catch (e) {
    if (s === cur) fail(e);
  }
}

/** Start syncing a chamber for `userId`. Shows the cached copy first when it is this person's copy of the same chamber. */
export async function startSync(chamberId: string, opts: { backend?: Backend; userId?: string } = {}): Promise<void> {
  if (s && s.chamberId === chamberId && !s.stopped && (!opts.userId || !s.userId || s.userId === opts.userId)) return;
  // Another chamber or another person: close the one on screen first, so nothing typed meanwhile lands in the wrong place.
  if (s) stopSync();
  const be = opts.backend ?? backend();
  const cur: Session = {
    chamberId,
    userId: opts.userId ?? '',
    be,
    chamber: { id: chamberId, name: '' },
    members: [],
    me: null,
    base: { data: {}, billing: null },
    versions: { data: 0, billing: 0 },
    tab: uid('u'),
    sent: { data: [], billing: [] },
    loaded: false,
    known: false,
    kept: [],
    pulling: null,
    pushing: false,
    inFlight: null,
    dirty: false,
    refreshAfterPush: false,
    timer: null,
    retry: null,
    backoff: 2000,
    unlisten: null,
    cleanup: [],
    stopped: false,
  };
  s = cur;
  setState({ ...SYNC_OFF, status: 'loading', chamberId });
  markOpen(cur);

  let saved = savedCopy();
  if (!saved && cloudCopyIsBig()) saved = savedCopy((await readBigCloudCopy()) ?? 'null');
  if (saved && (saved.chamber.id !== chamberId || (opts.userId && saved.me.id !== opts.userId))) {
    clearCloudCopy();
    saved = null;
  }
  const waiting = saved && readUnsent(saved.me.id, chamberId).length > 0 && navigator.locks ? await openTabs() : new Set<string>();
  if (s !== cur || cur.stopped) return;
  if (saved) {
    cur.userId ||= saved.me.id;
    cur.me = saved.me;
    cur.chamber = saved.chamber;
    cur.base = saved.base;
    cur.versions = saved.versions;
    cur.known = true;
    setState({ cases: saved.notes });
    let { data, billing } = saved.base;
    for (const u of leftOver(cur, saved.me.id, waiting)) {
      if (u.data) data = mergeDocs(u.data.base, u.data.local, data) as Half;
      if (u.billing && billing) billing = mergeDocs(u.billing.base, u.billing.local, billing) as Half;
      cur.kept.push(u.key);
    }
    attachPrivate(saved.me.id, chamberId);
    enterCloud(composeDb({ chamber: saved.chamber, me: saved.me, data, billing }), onLocalChange);
    keepUnsent(cur);
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) setState({ status: 'offline', error: OFFLINE });

  if (typeof window !== 'undefined') {
    const online = () => {
      if (s !== cur) return;
      cur.backoff = 2000;
      void (cur.loaded ? (hasLocalChanges() ? push() : pull()) : pull());
    };
    const focus = () => {
      if (s === cur && cur.loaded && !cur.pushing && !hasLocalChanges()) void pull();
    };
    // A phone may end the app at any moment once it is out of sight: send what is still waiting for its turn now.
    const sendNow = () => {
      if (s !== cur || !cur.timer) return;
      clearTimeout(cur.timer);
      cur.timer = null;
      void push();
    };
    const hidden = () => document.visibilityState === 'hidden' && sendNow();
    const leaving = (e: BeforeUnloadEvent) => {
      if (s === cur && ((state.atRisk && hasLocalChanges()) || privateAtRisk())) e.preventDefault();
    };
    window.addEventListener('online', online);
    window.addEventListener('focus', focus);
    window.addEventListener('pagehide', sendNow);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('beforeunload', leaving);
    cur.cleanup.push(() => {
      window.removeEventListener('online', online);
      window.removeEventListener('focus', focus);
      window.removeEventListener('pagehide', sendNow);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('beforeunload', leaving);
    });
  }
  try {
    cur.unlisten = be.listen(chamberId, (kind, version) => void onRemote(kind, version));
  } catch {
    /* realtime unavailable — focus/online refresh still keeps us current */
  }
  await pull();
}

/** Re-load chamber, members and data now (e.g. after changing members): a load already under way may have missed it. */
export async function refreshSync(): Promise<void> {
  await s?.pulling;
  await pull();
}

/** Push pending changes now and wait for them, the save already under way included (used before signing out). */
export async function flushSync(): Promise<void> {
  const cur = s;
  if (!cur) return;
  for (let i = 0; i < 4; i++) {
    if (cur.timer) clearTimeout(cur.timer);
    cur.timer = null;
    await push();
    if (s !== cur || !hasLocalChanges() || state.status === 'offline' || state.status === 'error') return;
  }
  schedulePush();
}

/** True when this device has edits the server hasn't accepted yet, also before the app has opened the chamber (log-in pages). */
export function hasUnsyncedChanges(): boolean {
  if (s) return hasLocalChanges();
  const c = savedCopy();
  if (c) return readUnsent(c.me.id, c.chamber.id).length > 0;
  const me = cloudCopyIsBig() ? storedLogin()?.id : undefined;
  return !!me && readUnsent(me).length > 0;
}

/** Stop the engine and close this person's copy on the device; what was never sent stays for them. */
function teardown() {
  if (!s) return;
  clearCloudCopy();
  keepUnsent(s); // there already, unless the device was full
  s.stopped = true;
  if (s.timer) clearTimeout(s.timer);
  if (s.retry) clearTimeout(s.retry);
  s.unlisten?.();
  s.cleanup.forEach((fn) => fn());
  s = null;
}

/**
 * Stop syncing and go back to this device's own practice. The chamber's copy is removed from this device; edits the
 * server never got are put aside for the same person and chamber, so no way of ending a session loses work.
 */
export function stopSync() {
  if (s) teardown();
  else savedCopy(); // one left by the version before this: its unsent work is put aside first
  detachPrivate({ forget: true });
  forgetSentPrivate();
  leaveCloud();
  setState(SYNC_OFF);
}

const COPYING = 'lb.copying.v1';
/** A chamber this person created here that this device's cases were meant for, when the copy did not finish. */
export function unfinishedCopy(): string | null {
  try {
    const x = JSON.parse(window.localStorage.getItem(COPYING) ?? 'null') as { chamberId?: string; userId?: string } | null;
    return x?.chamberId && x.userId === storedLogin()?.id ? x.chamberId : null;
  } catch {
    return null;
  }
}
/** The copy is done, or the person chose to open the chamber without it. */
export function endCopy() {
  try {
    window.localStorage.removeItem(COPYING);
  } catch {
    /* ignore */
  }
}

const MOVED = 'lb.moved.v1';
interface Moved {
  /** The device practice as it was copied: changed since, it is the person's own work again. */
  savedAt: string;
  /** All its uploaded files reached the server. */
  files: boolean;
  /** The person was asked and wants to keep it. */
  kept?: boolean;
}
function noteMoved(files: boolean, kept?: boolean): Moved | null {
  const note: Moved = { savedAt: deviceSavedAt() ?? '', files, kept };
  try {
    window.localStorage.setItem(MOVED, JSON.stringify(note));
  } catch {
    /* storage full: asked again the next time */
  }
  return note;
}
/** This device's own practice when it is only an old copy of what was moved into an account. It opens without logging in. */
export function movedCopy(): Moved | null {
  try {
    const savedAt = deviceSavedAt();
    const note = JSON.parse(window.localStorage.getItem(MOVED) ?? 'null') as Moved | null;
    if (!savedAt || note) return note?.savedAt === savedAt ? note : null;
    // Moved before the app kept a note of it: everything in it is in the chamber that is open.
    const [own, here] = [devicePractice(), getMode() === 'cloud' ? getDb() : null];
    if (!own?.cases.length || !here) return null;
    for (const k of ['cases', 'clients', 'diary', 'tasks', 'docs'] as const) {
      const ids = new Set(here[k].map((x) => x.id));
      if (!own[k].every((x) => ids.has(x.id))) return null;
    }
    const sent = new Set(here.docs.filter((d) => d.storagePath).map((d) => d.id));
    return noteMoved(own.docs.every((d) => !d.blobKey || sent.has(d.id)));
  } catch {
    return null;
  }
}
/** The person wants to keep the old copy: not asked again. */
export function keepMovedCopy() {
  noteMoved(!!movedCopy()?.files, true);
}

/** Compare a half while ignoring where its files landed: that is filled in later, as each upload finishes. */
const content = (kind: Kind, h: Half) => {
  const n = norm(kind, h);
  return kind === 'data' ? { ...n, docs: (n.docs as DocFile[]).map((d) => ({ ...d, storagePath: undefined, size: undefined })) } : n;
};

/** The device's own practice with what belongs to its one person put under their account's id: in a chamber nobody is called 'me'. */
function underAccount(db: Db, id: string | undefined): Db {
  if (!id) return db;
  const own = (x: string) => (x === DEVICE_ME.id ? id : x);
  return {
    ...db,
    cases: db.cases.map((c) => ({ ...c, assignedTo: (c.assignedTo ?? []).map(own), work: c.work?.map((w) => ({ ...w, by: own(w.by) })) })),
    tasks: db.tasks.map((t) => ({ ...t, assigneeId: own(t.assigneeId) })),
    diary: db.diary.map((e) => ({ ...e, authorId: own(e.authorId) })),
    books: db.books.map((b) => ({ ...b, ownerId: own(b.ownerId) })),
    docs: db.docs.map((d) => ({ ...d, uploadedBy: own(d.uploadedBy) })),
    userTemplates: db.userTemplates?.map((t) => ({ ...t, ownerId: t.ownerId && own(t.ownerId) })),
  };
}

/**
 * Copy this device's own practice ("mine" mode) into a brand-new chamber (both rows at version 1).
 * Uploaded files go first (continue on error; failures are retried later from this device), so the
 * document rows arrive already pointing at their shared copies. Returns the file counts.
 * Can be run again for the same chamber when the connection dropped half way: a half already there is left alone.
 */
export async function uploadLocal(
  chamberId: string,
  opts: { backend?: Backend; onFileProgress?: (p: { done: number; total: number; name: string }) => void } = {},
): Promise<BringResult> {
  const none: BringResult = { total: 0, uploaded: 0, pending: 0, tooBig: [], paths: {} };
  const be = opts.backend ?? backend();
  if (getMode() !== 'mine') {
    endCopy();
    return none;
  }
  try {
    window.localStorage.setItem(COPYING, JSON.stringify({ chamberId, userId: storedLogin()?.id }));
  } catch {
    /* storage full: a dropped connection then means starting the copy again by hand */
  }
  const { data, billing } = splitDb(underAccount(getDb(), storedLogin()?.id));
  const docs = data.docs as DocFile[];
  const files = docs.some((d) => d.blobKey) ? await uploadLocalFiles(chamberId, docs, opts.onFileProgress) : none;
  data.docs = docs.map((d) => (files.paths[d.id] ? { ...d, ...files.paths[d.id] } : d));
  for (const [kind, half] of [['data', data], ['billing', billing]] as [Kind, Half][]) {
    if ((await be.saveDoc(chamberId, kind, half, 1)) !== -1) continue;
    const there = await be.loadDoc(chamberId, kind);
    if (!there || !same(content(kind, there.data), content(kind, half))) throw new Error('The new chamber already has data — nothing was copied.');
  }
  endCopy();
  noteMoved(docs.every((d) => !d.blobKey || !!files.paths[d.id]));
  return files;
}

/** The person has seen the "some changes were undone" notice. */
export function dismissUndone() {
  setState({ undone: [] });
}
/** The person has read the notice about these cases. */
export function dismissCaseNotes(why: CaseNote['why']) {
  setState({ cases: state.cases.filter((n) => n.why !== why) });
  if (s) saveAgreed(s);
}
