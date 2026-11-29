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
import { mergeDocs } from './cloud/merge';
import { cloudEnabled, supabase } from './cloud/client';
import { cleanPrivate, emptyPrivate, isEmptyPrivate, sharedHoldsPrivate, type PrivatePart } from './privateSplit';
import { getSharedDb, getMode, privateLayerChanged, setPrivateLayer, updateDb } from './store';

export interface PrivateRow {
  data: PrivatePart;
  /** When this copy was saved (kept inside the row's data so the exact string round-trips). */
  savedAt: string;
}

/** Everything this module needs from the server, so tests (and the Playwright fake) can swap it. */
export interface PrivateBackend {
  /** The row, null when there is none yet, or 'missing' when the table has not been created on the server. */
  load(userId: string, chamberId: string): Promise<PrivateRow | null | 'missing'>;
  /** 'missing' when the table has not been created on the server. */
  save(userId: string, chamberId: string, row: PrivateRow): Promise<void | 'missing'>;
}

/** PostgREST answers this way when a table is not there (not yet created by the operator). */
function tableMissing(e: unknown): boolean {
  const err = e as { code?: string; message?: string };
  return err?.code === 'PGRST205' || err?.code === '42P01' || /user_private_data|schema cache|does not exist/i.test(err?.message ?? '');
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
    async save(userId, chamberId, row) {
      const { error } = await supabase()
        .from('user_private_data')
        .upsert({ user_id: userId, chamber_id: chamberId, data: { ...row.data, savedAt: row.savedAt }, updated_at: new Date().toISOString() });
      if (error) {
        if (tableMissing(error)) return 'missing';
        throw error;
      }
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
}

interface Session extends Saved {
  userId: string;
  chamberId: string;
  status: PrivateStatus;
  timer: ReturnType<typeof setTimeout> | null;
  busy: boolean;
  again: boolean;
  cleanup: (() => void)[];
}

const KEY = (u: string, c: string) => `lb.priv.v1.${u}.${c}`;
export const PRIVATE_DEBOUNCE_MS = 800;

let s: Session | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

const canon = (x: unknown): string =>
  JSON.stringify(x, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]])) : v));
const same = (a: unknown, b: unknown) => canon(a) === canon(b);

function readSaved(userId: string, chamberId: string): Saved {
  try {
    const raw = window.localStorage.getItem(KEY(userId, chamberId));
    if (raw) {
      const o = JSON.parse(raw) as Partial<Saved>;
      return { local: cleanPrivate(o.local), base: o.base ? cleanPrivate(o.base) : null, seen: typeof o.seen === 'string' ? o.seen : '', serverOk: !!o.serverOk };
    }
  } catch {
    /* unreadable: start empty */
  }
  return { local: emptyPrivate(), base: null, seen: '', serverOk: false };
}

function writeSaved() {
  if (!s) return;
  try {
    window.localStorage.setItem(KEY(s.userId, s.chamberId), JSON.stringify({ local: s.local, base: s.base, seen: s.seen, serverOk: s.serverOk } satisfies Saved));
  } catch {
    /* storage full: the in-memory copy still works for this visit and is sent to the server */
  }
}

function setStatus(st: PrivateStatus) {
  if (!s || s.status === st) return;
  s.status = st;
  emit();
}

const merge = (base: PrivatePart | null, local: PrivatePart, remote: PrivatePart) =>
  cleanPrivate(mergeDocs((base ?? emptyPrivate()) as never, local as never, remote as never));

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
/** True when the device has private edits the server has not got yet. */
export function hasUnsyncedPrivate(): boolean {
  return !!s && !same(s.local, s.base ?? emptyPrivate());
}

/**
 * Start (or keep) the private store for this person in this chamber. Safe to call on every refresh.
 * Shows the device copy at once and fetches the server copy in the background.
 */
export function attachPrivate(userId: string, chamberId: string) {
  if (!userId || !chamberId) return;
  if (s && s.userId === userId && s.chamberId === chamberId) return;
  detachPrivate();
  const saved = readSaved(userId, chamberId);
  const cur: Session = { ...saved, userId, chamberId, status: 'loading', timer: null, busy: false, again: false, cleanup: [] };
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
    ready: () => cur.serverOk,
  });
  if (typeof window !== 'undefined') {
    const refresh = () => {
      if (s === cur && !cur.busy && !cur.timer) void pull();
    };
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    cur.cleanup.push(
      () => window.removeEventListener('online', refresh),
      () => window.removeEventListener('focus', refresh),
    );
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
      if (row.savedAt !== cur.seen || !cur.base) {
        const merged = merge(cur.base, cur.local, row.data);
        cur.base = row.data;
        cur.seen = row.savedAt;
        if (!same(merged, cur.local)) {
          cur.local = merged;
          privateLayerChanged();
        }
      }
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
  } catch {
    if (s === cur) setStatus(cur.serverOk ? 'offline' : 'device');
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
    return void pull();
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
    if (row && row.savedAt !== cur.seen) {
      const merged = merge(cur.base, cur.local, row.data);
      cur.base = row.data;
      cur.seen = row.savedAt;
      if (!same(merged, cur.local)) {
        cur.local = merged;
        privateLayerChanged();
      }
    }
    if (same(cur.local, cur.base ?? emptyPrivate()) && row) {
      writeSaved();
      setStatus('synced');
      return;
    }
    const sent = cur.local;
    const savedAt = new Date().toISOString();
    const r = await be.save(cur.userId, cur.chamberId, { data: sent, savedAt });
    if (s !== cur) return;
    if (r === 'missing') {
      setStatus('device');
      return;
    }
    cur.base = sent;
    cur.seen = savedAt;
    writeSaved();
    setStatus(same(cur.local, sent) ? 'synced' : 'saving');
    if (!same(cur.local, sent)) cur.again = true;
  } catch {
    if (s === cur) setStatus('offline');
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
 * colleague's edit brought back. Runs only once the private store has answered, so nothing moves to
 * a place this person's other devices cannot reach.
 */
export function moveOutOfShared() {
  const cur = s;
  if (!cur || !cur.serverOk || getMode() !== 'cloud') return;
  if (!sharedHoldsPrivate(getSharedDb(), cur.local, { meId: cur.userId, booksPrivate: true })) return;
  updateDb(() => {});
}

/** Push now and wait (used before signing out). */
export async function flushPrivate(): Promise<void> {
  const cur = s;
  if (!cur) return;
  if (cur.timer) {
    clearTimeout(cur.timer);
    cur.timer = null;
  }
  if (hasUnsyncedPrivate()) await push();
}

/** For tests. */
export function _privateForTest() {
  return { session: () => s };
}
