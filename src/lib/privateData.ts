/**
 * The signed-in person's private items in a cloud chamber: cases, notes, tasks and files they chose not to
 * share, and their Law Books shelf (see lib/privateSplit.ts for exactly what counts).
 *
 * Stored on this device (`lb.priv.v1.<userId>.<chamberId>`) and in `user_private_data`
 * (supabase/personal.sql): one row per person per chamber that only that person can read or write —
 * chamber colleagues, seniors included, cannot see it.
 *
 * Sync: the device copy is shown at once; the server row is fetched and three-way merged with it
 * (base = the last copy both agreed on), so edits made on two devices are both kept. Edits are sent
 * ~800 ms after the last change; before each send the latest row is fetched and merged first.
 * If the table has not been created yet, everything stays on this device ("device" status) and the
 * Law Books shelf stays where it was, so nothing disappears from the person's other devices.
 */
import { mergeDocs, type DateClash } from './cloud/merge';
import { same } from './cloud/patch';
import { cloudEnabled, reportCaught, storedLogin, supabase } from './cloud/client';
import { backToPrivate, cleanPrivate, emptyPrivate, isEmptyPrivate, PRIVATE_KEYS, rowKey, sharedHoldsPrivate, type PrivatePart, type RowKey } from './privateSplit';
import { getSharedDb, getMode, keepText, privateLayerChanged, setPrivateLayer, uid, updateDb } from './store';
import type { DocFile } from '../types';

export interface PrivateRow {
  data: PrivatePart;
  /** When this copy was saved, and a mark that makes it unlike any other (kept inside the row's data so the exact string round-trips). */
  savedAt: string;
}

/** Everything this module needs from the server, so tests (and the Playwright fake) can swap it. */
export interface PrivateBackend {
  /** The row, null when there is none yet, or 'missing' when the table has not been created on the server. */
  load(userId: string, chamberId: string): Promise<PrivateRow | null | 'missing'>;
  /**
   * Save over the row that was just read (`seen`: its savedAt, null when there was none). 'clash' when another device
   * has saved since, and nothing was changed; 'missing' when the table has not been created on the server.
   */
  save(userId: string, chamberId: string, row: PrivateRow, seen: string | null): Promise<void | 'missing' | 'clash'>;
  /** Every chamber this person has a row for, also ones they have left (they may still read and remove those). */
  chambers?(userId: string): Promise<string[]>;
  remove?(userId: string, chamberId: string): Promise<void>;
}

/** PostgREST answers this way when a table is not there (not yet created by the operator). A refused save names the table too, so the name alone says nothing. */
export function tableMissing(e: unknown): boolean {
  const err = e as { code?: string; message?: string };
  return err?.code === 'PGRST205' || err?.code === '42P01' || /schema cache|does not exist/i.test(err?.message ?? '');
}

export function supabasePrivateBackend(): PrivateBackend {
  return {
    async load(userId, chamberId) {
      const { data, error } = await supabase().from('user_private_data').select('data').eq('user_id', userId).eq('chamber_id', chamberId).maybeSingle();
      if (error) {
        if (tableMissing(error)) return 'missing';
        throw error;
      }
      if (!data) return null;
      const d = (data.data ?? {}) as { savedAt?: unknown };
      return { data: cleanPrivate(data.data), savedAt: typeof d.savedAt === 'string' ? d.savedAt : '' };
    },
    async save(userId, chamberId, row, seen) {
      const table = supabase().from('user_private_data');
      const next = { data: { ...row.data, savedAt: row.savedAt }, updated_at: new Date().toISOString() };
      const mark = 'data->>savedAt';
      const old = () => table.update(next).eq('user_id', userId).eq('chamber_id', chamberId);
      const { data, error } = seen === null ? await table.insert({ user_id: userId, chamber_id: chamberId, ...next }).select('chamber_id') : await (seen ? old().eq(mark, seen) : old().is(mark, null)).select('chamber_id');
      if (error) {
        if (tableMissing(error)) return 'missing';
        if (error.code === '23505') return 'clash'; // the first copy came from another device
        throw error;
      }
      if (!data?.length) return 'clash';
    },
    async chambers(userId) {
      const { data, error } = await supabase().from('user_private_data').select('chamber_id').eq('user_id', userId);
      if (error) throw error;
      return ((data ?? []) as { chamber_id: string }[]).map((r) => r.chamber_id);
    },
    async remove(userId, chamberId) {
      const { error } = await supabase().from('user_private_data').delete().eq('user_id', userId).eq('chamber_id', chamberId);
      if (error) throw error;
    },
  };
}

let injected: PrivateBackend | null = null;
/** Tests / the Playwright fake: use another backend. Pass null to go back to Supabase. */
export function setPrivateBackend(b: PrivateBackend | null) {
  injected = b;
}
const backend = (): PrivateBackend | null => injected ?? (cloudEnabled ? supabasePrivateBackend() : null);

/**
 * - loading: fetching the server copy
 * - synced:  the server has everything
 * - saving:  changes waiting to be sent
 * - offline: the server could not be reached; changes are kept on this device and sent later
 * - device:  the server has no private store yet (SQL not run): private items stay on this device only
 */
export type PrivateStatus = 'off' | 'loading' | 'synced' | 'saving' | 'offline' | 'device';

interface Saved {
  local: PrivatePart;
  base: PrivatePart | null;
  /** savedAt of the server row `base` came from. */
  seen: string;
  /** The server's private store has answered at least once. */
  serverOk: boolean;
  /**
   * Records changed on one device although another (this one or theirs) had taken them out of the private store meanwhile,
   * as they were before the change. They may have been shared: then the change belongs in the chamber's copy
   * (lib/privateSplit.ts).
   */
  before?: PrivatePart;
}

interface Session extends Saved {
  userId: string;
  chamberId: string;
  status: PrivateStatus;
  timer: ReturnType<typeof setTimeout> | null;
  busy: boolean;
  again: boolean;
  /** This device is full: what was not sent yet is only on this page. */
  atRisk: boolean;
  cleanup: (() => void)[];
}

const PREFIX = 'lb.priv.v1.';
const KEY = (u: string, c: string) => `${PREFIX}${u}.${c}`;
export const PRIVATE_DEBOUNCE_MS = 800;

let s: Session | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

function rawSaved(userId: string, chamberId: string): string | null {
  try {
    return window.localStorage.getItem(KEY(userId, chamberId));
  } catch {
    return null; // storage unavailable
  }
}
function readSaved(userId: string, chamberId: string, raw = rawSaved(userId, chamberId)): Saved {
  try {
    if (raw) {
      const o = JSON.parse(raw) as Partial<Saved>;
      return {
        local: cleanPrivate(o.local),
        base: o.base ? cleanPrivate(o.base) : null,
        seen: typeof o.seen === 'string' ? o.seen : '',
        serverOk: !!o.serverOk,
        before: o.before && cleanPrivate(o.before),
      };
    }
  } catch {
    /* unreadable: start empty */
  }
  return { local: emptyPrivate(), base: null, seen: '', serverOk: false };
}

/** The text this tab last read or wrote. */
let mySaved: string | null = null;
function writeSaved() {
  const cur = s;
  if (!cur) return;
  const key = KEY(cur.userId, cur.chamberId);
  const there = rawSaved(cur.userId, cur.chamberId);
  if (there && there !== mySaved) {
    // Another tab has saved here since: what it has not sent yet must not be lost under this copy.
    // Both copies are compared with what this tab last saw there, so neither tab's edits read as "unchanged".
    const other = readSaved(cur.userId, cur.chamberId, there);
    const seen = readSaved(cur.userId, cur.chamberId, mySaved).local;
    const both = merge(seen, cur.local, other.local);
    if (!same(both, cur.local)) {
      cur.before = noteBefore(cur, seen, both, other.local);
      cur.local = both;
      privateLayerChanged();
    }
  }
  const text = JSON.stringify({ local: cur.local, base: cur.base, seen: cur.seen, serverOk: cur.serverOk, before: cur.before } satisfies Saved);
  const kept = keepText(key, text);
  if (kept) mySaved = text;
  const atRisk = !kept && !same(cur.local, cur.base ?? emptyPrivate());
  if (atRisk !== cur.atRisk) {
    cur.atRisk = atRisk;
    emit();
  }
}
/** True when this device is full and private changes not sent yet are only on this page. */
export const privateAtRisk = (): boolean => !!s?.atRisk;

function setStatus(st: PrivateStatus) {
  if (!s || s.status === st) return;
  s.status = st;
  emit();
}

let tellClashes: (c: DateClash[]) => void = () => {};
/** Who tells the person that a private case was given two different next dates on two devices (lib/cloud/sync.ts). */
export function onPrivateClash(fn: (c: DateClash[]) => void) {
  tellClashes = fn;
}

function merge(base: PrivatePart | null, local: PrivatePart, remote: PrivatePart): PrivatePart {
  const clashes: DateClash[] = [];
  const out = cleanPrivate(mergeDocs((base ?? emptyPrivate()) as never, local as never, remote as never, clashes));
  if (clashes.length) tellClashes(clashes);
  return out;
}

/** `before` after `cur.local` (still the old one) and `theirs`, which both come from `base`, were merged into `merged`. */
function noteBefore(cur: Session, base: PrivatePart | null, merged: PrivatePart, theirs: PrivatePart): PrivatePart | undefined {
  const before = emptyPrivate() as unknown as Record<string, object[]>;
  for (const k of PRIVATE_KEYS) {
    if (k === 'links') continue;
    const key = (x: object) => rowKey(k as RowKey, x);
    const [here, there, had] = [merged, theirs, cur.local].map((p) => new Set(p[k].map(key)));
    const kept = (cur.before?.[k] ?? []).filter((x) => here.has(key(x)));
    before[k] = [...kept, ...(base?.[k] ?? []).filter((x) => here.has(key(x)) && !(there.has(key(x)) && had.has(key(x))) && !kept.some((y) => key(y) === key(x)))];
  }
  return isEmptyPrivate(before as unknown as PrivatePart) ? undefined : (before as unknown as PrivatePart);
}

/** Merge a newer server row into this device's copy, which is then compared with that row. */
function takeRow(cur: Session, row: PrivateRow) {
  const merged = merge(cur.base, cur.local, row.data);
  cur.before = noteBefore(cur, cur.base, merged, row.data);
  cur.base = row.data;
  cur.seen = row.savedAt;
  if (same(merged, cur.local)) return;
  cur.local = merged;
  privateLayerChanged();
}
/** What this device's private copy is compared with to find its own edits. */
let compared: { base: PrivatePart | null; before?: PrivatePart; all: PrivatePart | null } | null = null;
function baseFor(cur: Session): PrivatePart | null {
  if (!cur.before) return cur.base;
  if (compared?.base !== cur.base || compared.before !== cur.before) {
    const all = Object.fromEntries(PRIVATE_KEYS.map((k) => [k, [...cur.before![k], ...(cur.base?.[k] ?? [])]])) as unknown as PrivatePart;
    compared = { base: cur.base, before: cur.before, all };
  }
  return compared.all;
}

/** Status of the private store for the signed-in person ('off' outside a cloud chamber). */
export function privateStatus(): PrivateStatus {
  return s?.status ?? 'off';
}
export function subscribePrivate(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
/** True when the device has private edits the server has not got yet, also before the app has opened the chamber (log-in pages). */
export function hasUnsyncedPrivate(): boolean {
  if (s) return !same(s.local, s.base ?? emptyPrivate());
  const me = storedLogin()?.id;
  return !!me && savedChambers(me).some((c) => privateUnsentAt(KEY(me, c)));
}

/** True when the private copy kept under this storage key holds something its owner's server copy does not, or cannot be read. */
export function privateUnsentAt(key: string): boolean {
  try {
    JSON.parse(window.localStorage.getItem(key) ?? '');
  } catch {
    return true; // cannot tell, so it stays
  }
  const [userId, chamberId] = key.slice(PREFIX.length).split('.');
  const saved = readSaved(userId, chamberId);
  return !same(saved.local, saved.base ?? emptyPrivate());
}

/** Take every private copy off this device that its owner's server copy has in full (nobody is signed in any more). */
export function forgetSentPrivate() {
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith(PREFIX) && !privateUnsentAt(k)) window.localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
}

/** The documents in every private copy on this device, whoever's they are (to decide which files must stay). */
export function privateDocsHere(): DocFile[] {
  try {
    return Object.keys(window.localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .flatMap((k) => readSaved(...(k.slice(PREFIX.length).split('.') as [string, string])).local.docs);
  } catch {
    return [];
  }
}

/** Chambers this person has a private copy for on this device. */
function savedChambers(userId: string): string[] {
  try {
    const mine = `${PREFIX}${userId}.`;
    return Object.keys(window.localStorage).filter((k) => k.startsWith(mine)).map((k) => k.slice(mine.length));
  } catch {
    return [];
  }
}

/**
 * Start (or keep) the private store for this person in this chamber. Safe to call on every refresh.
 * Shows the device copy at once and fetches the server copy in the background.
 */
export function attachPrivate(userId: string, chamberId: string) {
  if (!userId || !chamberId) return;
  if (s && s.userId === userId && s.chamberId === chamberId) return;
  detachPrivate();
  mySaved = rawSaved(userId, chamberId); // what is edited from here on follows it, and is never a second opinion about it
  const saved = readSaved(userId, chamberId, mySaved);
  const cur: Session = { ...saved, userId, chamberId, status: 'loading', timer: null, busy: false, again: false, atRisk: false, cleanup: [] };
  s = cur;
  setPrivateLayer({
    meId: userId,
    get: () => cur.local,
    set: (p) => {
      if (s !== cur || same(p, cur.local)) return;
      cur.local = p;
      writeSaved();
      schedule();
    },
    base: () => baseFor(cur),
    seen: () => cur.seen,
    ready: () => cur.serverOk,
  });
  if (typeof window !== 'undefined') {
    const refresh = () => {
      if (s === cur && !cur.busy && !cur.timer) void pull();
    };
    // A phone may end the app at any moment once it is out of sight: send what is still waiting for its turn now.
    const sendNow = () => {
      if (s !== cur || !cur.timer) return;
      clearTimeout(cur.timer);
      cur.timer = null;
      void push();
    };
    const hidden = () => document.visibilityState === 'hidden' && sendNow();
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('pagehide', sendNow);
    document.addEventListener('visibilitychange', hidden);
    cur.cleanup.push(() => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pagehide', sendNow);
      document.removeEventListener('visibilitychange', hidden);
    });
  }
  emit();
  void pull();
}

/**
 * Stop using the private store (signed out or left the chamber). With `forget`, the device copy is
 * removed too — but only when the server has all of it, so nothing private is ever lost.
 */
export function detachPrivate(opts: { forget?: boolean } = {}) {
  const cur = s;
  if (!cur) return;
  if (cur.timer) clearTimeout(cur.timer);
  cur.cleanup.forEach((fn) => fn());
  s = null;
  if (opts.forget && cur.serverOk && same(cur.local, cur.base ?? emptyPrivate())) {
    try {
      window.localStorage.removeItem(KEY(cur.userId, cur.chamberId));
    } catch {
      /* ignore */
    }
  }
  setPrivateLayer(null);
  emit();
}

function schedule(delay = PRIVATE_DEBOUNCE_MS) {
  const cur = s;
  if (!cur) return;
  if (cur.status === 'synced') setStatus('saving');
  if (cur.timer) clearTimeout(cur.timer);
  cur.timer = setTimeout(() => {
    cur.timer = null;
    void push();
  }, delay);
}

/** Bring in the server copy, merging it with what is on this device. */
async function pull(): Promise<void> {
  const cur = s;
  const be = backend();
  if (!cur || !be) {
    if (cur) setStatus(cur.serverOk ? 'offline' : 'device');
    return;
  }
  if (cur.busy) {
    cur.again = true;
    return;
  }
  cur.busy = true;
  try {
    const row = await be.load(cur.userId, cur.chamberId);
    if (s !== cur) return;
    if (row === 'missing') {
      setStatus('device');
      return;
    }
    const firstContact = !cur.serverOk;
    cur.serverOk = true;
    if (row) {
      if (row.savedAt !== cur.seen || !cur.base) takeRow(cur, row);
    } else if (cur.base && !isEmptyPrivate(cur.base)) {
      // The row was there before and is gone (removed on the server): keep what this device has and send it again.
      cur.base = null;
    }
    writeSaved();
    if (firstContact) privateLayerChanged(); // books may now move to the private store
    if (!same(cur.local, cur.base ?? emptyPrivate())) {
      setStatus('saving');
      cur.again = true;
    } else setStatus('synced');
    moveOutOfShared();
  } catch (e) {
    if (s === cur) {
      setStatus(cur.serverOk ? 'offline' : 'device');
      reportCaught(e);
    }
  } finally {
    cur.busy = false;
  }
  if (s === cur && cur.again) {
    cur.again = false;
    void push();
  }
}

/** Send this device's private copy (after merging in anything newer from the server). */
async function push(): Promise<void> {
  const cur = s;
  const be = backend();
  if (!cur || !be) return;
  if (cur.busy) {
    cur.again = true;
    return;
  }
  if (cur.status === 'device' && !cur.serverOk) {
    // No private store on the server yet: look again (the operator may have just created it).
    return pull();
  }
  cur.busy = true;
  try {
    const row = await be.load(cur.userId, cur.chamberId);
    if (s !== cur) return;
    if (row === 'missing') {
      setStatus('device');
      return;
    }
    cur.serverOk = true;
    if (row && row.savedAt !== cur.seen) takeRow(cur, row);
    if (same(cur.local, cur.base ?? emptyPrivate()) && row) {
      writeSaved();
      setStatus('synced');
      return;
    }
    const sent = cur.local;
    const savedAt = uid(`${new Date().toISOString()}-`); // never the same on two devices
    const r = await be.save(cur.userId, cur.chamberId, { data: sent, savedAt }, row ? row.savedAt : null);
    if (s !== cur) return;
    if (r === 'missing') {
      setStatus('device');
      return;
    }
    if (r !== 'clash') {
      cur.before = noteBefore(cur, null, cur.local, sent); // what has left the private store since needs no note any more
      cur.base = sent;
      cur.seen = savedAt;
    }
    writeSaved();
    const all = r !== 'clash' && same(cur.local, sent);
    setStatus(all ? 'synced' : 'saving');
    if (!all) cur.again = true; // after a clash: read the other device's copy, merge and try again
  } catch (e) {
    if (s === cur) {
      setStatus('offline');
      reportCaught(e);
    }
  } finally {
    cur.busy = false;
  }
  if (s === cur && cur.again) {
    cur.again = false;
    schedule();
  }
}

/**
 * Move anything that belongs in the private store out of the chamber's shared copy: this person's Law
 * Books (once the private store is reachable), and records made private on another device that a
 * colleague's edit brought back. The other way round, a private copy left behind when its record was shared on another
 * device goes. Runs only once the private store has answered, so nothing moves to a place this person's other devices
 * cannot reach.
 */
export function moveOutOfShared() {
  const cur = s;
  if (!cur || !cur.serverOk || getMode() !== 'cloud') return;
  if (!sharedHoldsPrivate(getSharedDb(), cur.local, { meId: cur.userId, booksPrivate: true })) return;
  updateDb(() => {});
}

/**
 * Records the version before this one made private here and the chamber was not told of yet (`gone`: missing from its
 * copy on screen). It left no stamp on them, and without one the chamber would keep its copy for everybody to see.
 */
export function stampOlderMoves(userId: string, chamberId: string, gone: Partial<Record<RowKey, Set<string>>>) {
  const saved = readSaved(userId, chamberId);
  const local = { ...saved.local } as unknown as Record<string, object[]>;
  for (const [k, ids] of Object.entries(gone)) {
    const moved = (x: { private?: boolean }) => !!x.private && ids.has(rowKey(k as RowKey, x));
    if (local[k]) local[k] = local[k].map((x) => (moved(x) ? backToPrivate([x])[0] : x));
  }
  if (!same(local, saved.local)) keepText(KEY(userId, chamberId), JSON.stringify({ ...saved, local }));
}

/** Records this person shared but may not add to the chamber: they are private again, with what belongs to them. */
export function takeBack(rows: Partial<Record<RowKey, object[]>>) {
  const cur = s;
  if (!cur) return;
  const next = { ...cur.local } as unknown as Record<string, object[]>;
  for (const [k, list] of Object.entries(rows)) {
    const back = new Set(list.map((x) => rowKey(k as RowKey, x)));
    next[k] = [...next[k].filter((x) => !back.has(rowKey(k as RowKey, x))), ...backToPrivate(list)];
  }
  cur.local = next as unknown as PrivatePart;
  writeSaved();
  privateLayerChanged();
  updateDb(() => {}); // notes and tasks of a case follow it
  schedule();
}

/** Push now and wait (used before signing out). */
export async function flushPrivate(): Promise<void> {
  const cur = s;
  if (!cur) return;
  if (cur.timer) {
    clearTimeout(cur.timer);
    cur.timer = null;
  }
  // A load or save already under way finishes first; what was typed since goes with the next one.
  for (let i = 0; i < 30 && s === cur && hasUnsyncedPrivate(); i++) {
    if (cur.busy) await new Promise((r) => setTimeout(r, 200));
    else {
      await push();
      if (cur.status === 'offline' || cur.status === 'device') return;
    }
  }
}

// ── Private items kept in a chamber the person has left (or was removed from) ─
export interface LeftBehind {
  chamberId: string;
  data: PrivatePart;
  /** Cases, notes, tasks, documents, books and templates in it. */
  items: number;
}

/** How many things a person would recognise as theirs are in a private part. */
export const privateCount = (p: PrivatePart | null): number =>
  p ? p.cases.length + p.diary.length + p.tasks.length + p.docs.length + p.books.length + p.userTemplates.length : 0;

/**
 * Private items this person kept in chambers they are not in any more. Those rows are still theirs to read, but no
 * chamber they can open shows them. `memberOf` must be the complete list of their chambers, fresh from the server.
 */
export async function privateLeftBehind(userId: string, memberOf: string[]): Promise<LeftBehind[]> {
  const be = backend();
  if (!be?.chambers) return [];
  const out: LeftBehind[] = [];
  for (const chamberId of new Set([...(await be.chambers(userId)), ...savedChambers(userId)])) {
    if (memberOf.includes(chamberId)) continue;
    const row = await be.load(userId, chamberId);
    // Edits this device had not sent when they left are part of it too.
    const saved = readSaved(userId, chamberId);
    const data = row && row !== 'missing' ? merge(saved.base, saved.local, row.data) : saved.local;
    if (privateCount(data)) out.push({ chamberId, data, items: privateCount(data) });
  }
  return out;
}

/** Bring those items into the chamber open now. The old copy goes only once the server holds the new one. */
export async function bringPrivate(from: LeftBehind): Promise<void> {
  const cur = s;
  const be = backend();
  if (!cur || !cur.serverOk || !be) throw new TypeError('Failed to fetch');
  const keyOf: Partial<Record<keyof PrivatePart, (x: never) => string>> = {
    fees: (x: { caseId: string }) => x.caseId,
    causeList: (x: { date: string; caseId: string }) => `${x.date}|${x.caseId}`,
  };
  const cases = new Set(from.data.cases.map((c) => c.id));
  const next = { ...cur.local } as unknown as Record<string, unknown[]>;
  for (const k of PRIVATE_KEYS) {
    if (k === 'links') continue; // they point at shared clients and precedents of the old chamber
    const key = (keyOf[k] ?? ((x: { id: string }) => x.id)) as (x: unknown) => string;
    const have = new Set(next[k].map(key));
    const add = (from.data[k] as { id: string; caseId?: string }[]).filter((x) => !have.has(key(x)));
    // A note, task or document of its own may point at one of the old chamber's cases, which is not here.
    const own = k === 'diary' || k === 'tasks' || k === 'docs';
    next[k] = [...next[k], ...add.map((x) => (own && x.caseId && !cases.has(x.caseId) ? { ...x, caseId: undefined } : x))];
  }
  cur.local = next as unknown as PrivatePart;
  writeSaved();
  privateLayerChanged();
  await flushPrivate();
  if (s !== cur || hasUnsyncedPrivate()) throw new TypeError('Failed to fetch'); // offline: they are here, and the old copy stays until they are sent
  await be.remove?.(cur.userId, from.chamberId);
  try {
    window.localStorage.removeItem(KEY(cur.userId, from.chamberId));
  } catch {
    /* ignore */
  }
}

/** For tests. */
export function _privateForTest() {
  return { session: () => s };
}
