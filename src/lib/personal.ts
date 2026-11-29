/**
 * Things that belong to one person, not to the chamber: bookmarked judgments, which dashboard cards are hidden,
 * and whether Dashboard / Today show their own schedule or the chamber's.
 * (Private cases, notes and tasks are kept separately, in lib/privateData.ts.)
 *
 * Kept on this device, and when signed in also in `user_private` (supabase/personal.sql), a table each person can
 * read and write only for themselves, so chamber colleagues (seniors included) never see it.
 * If that SQL has not been run yet, everything still works on this device.
 */
import { useEffect, useState } from 'react';
import { cloudEnabled, supabase } from './cloud/client';
import type { ScheduleView } from './privateSplit';
import { getMode, subscribe } from './store';

export interface Personal {
  /** Judgment ids, newest first. */
  bookmarks: string[];
  /** Dashboard cards this person has hidden. */
  hidden: string[];
  /** Dashboard and Today show this person's own schedule or the whole chamber's (chamber and firm plans). */
  schedule: ScheduleView;
  updatedAt: string;
}

const EMPTY: Personal = { bookmarks: [], hidden: [], schedule: 'chamber', updatedAt: '' };
const PREFIX = 'lb.me.v1.';

let who = 'local';
let state: Personal = EMPTY;
let loadedFor: string | null = null;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function clean(v: unknown): Personal {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Personal>;
  const strs = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((x): x is string => typeof x === 'string'))] : []);
  return {
    bookmarks: strs(o.bookmarks),
    hidden: strs(o.hidden),
    schedule: o.schedule === 'mine' ? 'mine' : 'chamber',
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : '',
  };
}

function readLocal(id: string): Personal {
  try {
    const raw = window.localStorage.getItem(PREFIX + id);
    return raw ? clean(JSON.parse(raw)) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function writeLocal() {
  try {
    window.localStorage.setItem(PREFIX + who, JSON.stringify(state));
  } catch {
    /* storage full or blocked: the in-memory copy still works for this visit */
  }
}

function emit() {
  listeners.forEach((fn) => fn());
}

async function cloudUser(): Promise<string | null> {
  if (!cloudEnabled || getMode() !== 'cloud') return null;
  try {
    const { data } = await supabase().auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/** Load this person's copy (once per person), preferring whichever of device or server is newer. */
async function ensureLoaded() {
  const uid = await cloudUser();
  const id = uid ?? 'local';
  if (loadedFor === id) return;
  loadedFor = id;
  who = id;
  state = readLocal(id);
  emit();
  if (!uid) return;
  try {
    const { data, error } = await supabase().from('user_private').select('data').eq('user_id', uid).maybeSingle();
    if (error) return; // table not created yet: stay on this device
    const remote = clean(data?.data);
    if (remote.updatedAt > state.updatedAt) {
      state = remote;
      writeLocal();
      emit();
    } else if (state.updatedAt && state.updatedAt > remote.updatedAt) {
      scheduleSave();
    }
  } catch {
    /* offline: the device copy is used until next time */
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void pushNow(), 800);
}

async function pushNow() {
  const uid = await cloudUser();
  if (!uid || uid !== who) return;
  try {
    await supabase().from('user_private').upsert({ user_id: uid, data: state, updated_at: new Date().toISOString() });
  } catch {
    /* kept on this device; sent with the next change */
  }
}

function change(fn: (p: Personal) => Personal) {
  state = { ...fn(state), updatedAt: new Date().toISOString() };
  writeLocal();
  emit();
  scheduleSave();
}

export function toggleBookmark(id: string) {
  change((p) => ({ ...p, bookmarks: p.bookmarks.includes(id) ? p.bookmarks.filter((b) => b !== id) : [id, ...p.bookmarks] }));
}

export function setHidden(card: string, hide: boolean) {
  change((p) => ({ ...p, hidden: hide ? [...new Set([...p.hidden, card])] : p.hidden.filter((h) => h !== card) }));
}

/** Show my own schedule or the chamber's on Dashboard and Today. */
export function setSchedule(view: ScheduleView) {
  change((p) => ({ ...p, schedule: view }));
}

/** Forget the loaded person (after sign-out), so the next person starts from their own copy. */
export function resetPersonal() {
  loadedFor = null;
  who = 'local';
  state = EMPTY;
  emit();
}

export function usePersonal(): Personal {
  const [p, setP] = useState<Personal>(state);
  useEffect(() => {
    const fn = () => setP(state);
    listeners.add(fn);
    void ensureLoaded().then(fn);
    // Signing in or out switches the store's mode: load that person's own copy.
    const off = subscribe(() => void ensureLoaded());
    return () => {
      listeners.delete(fn);
      off();
    };
  }, []);
  return p;
}

/** For tests. */
export function _personalForTest() {
  return { get: () => state, reset: () => ((loadedFor = null), (who = 'local'), (state = EMPTY)) };
}
