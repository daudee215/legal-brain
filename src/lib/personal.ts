/**
 * Things that belong to one person, not to the chamber: bookmarked judgments, which dashboard cards are hidden,
 * and whether Dashboard / Today show their own schedule or the chamber's.
 * (Private cases, notes and tasks are kept separately, in lib/privateData.ts.)
 *
 * Kept on this device, and when signed in also in `user_private` (supabase/personal.sql), a table each person can
 * read and write only for themselves, so chamber colleagues (seniors included) never see it. The server's copy is read
 * before every save and only what was changed here is applied to it, so another device's bookmarks stay.
 * If that SQL has not been run yet, everything still works on this device.
 */
import { useEffect, useState } from 'react';
import { cloudEnabled, storedLogin, supabase } from './cloud/client';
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
/** The copy last agreed with the server, null when this device has never compared: then nothing counts as taken away here. */
let agreed: Personal | null = null;
let loadedFor: string | null = null;
let busy = false;
let again = false;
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

function readLocal(id: string) {
  [state, agreed] = [EMPTY, null];
  try {
    const raw = window.localStorage.getItem(PREFIX + id);
    if (!raw) return;
    const o = JSON.parse(raw) as { agreed?: unknown };
    state = clean(o);
    agreed = o.agreed ? clean(o.agreed) : null;
  } catch {
    /* unreadable: start empty */
  }
}

function writeLocal() {
  try {
    window.localStorage.setItem(PREFIX + who, JSON.stringify(agreed ? { ...state, agreed } : state));
  } catch {
    /* storage full or blocked: the in-memory copy still works for this visit */
  }
}

function emit() {
  listeners.forEach((fn) => fn());
}

async function cloudUser(): Promise<string | null> {
  if (!cloudEnabled || getMode() !== 'cloud') return null;
  const kept = storedLogin()?.id; // also when the login cannot be renewed without signal
  if (kept) return kept;
  try {
    const { data } = await supabase().auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/** Load this person's copy from the device (once per person), then compare it with the server's. */
async function ensureLoaded() {
  const uid = await cloudUser();
  const id = uid ?? 'local';
  if (loadedFor === id) return;
  loadedFor = id;
  who = id;
  readLocal(id);
  emit();
  await syncNow();
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void syncNow(), 800);
}

/** The server's list with what was added and taken away on this device. */
function together(was: string[], mine: string[], theirs: string[]): string[] {
  const added = mine.filter((x) => !was.includes(x) && !theirs.includes(x));
  return [...added, ...theirs.filter((x) => !was.includes(x) || mine.includes(x))];
}
function merged(remote: Personal): Personal {
  const was = agreed ?? EMPTY;
  const changedHere = agreed ? state.schedule !== agreed.schedule : state.updatedAt > remote.updatedAt;
  return {
    bookmarks: together(was.bookmarks, state.bookmarks, remote.bookmarks),
    hidden: together(was.hidden, state.hidden, remote.hidden),
    schedule: changedHere ? state.schedule : remote.schedule,
    updatedAt: state.updatedAt > remote.updatedAt ? state.updatedAt : remote.updatedAt,
  };
}
const sameChoices = (a: Personal, b: Personal) => a.schedule === b.schedule && `${a.bookmarks}|${a.hidden}` === `${b.bookmarks}|${b.hidden}`;

/** Read the server's copy, bring both together and send the result if it is news there. Without an answer nothing is sent. */
async function syncNow() {
  const uid = await cloudUser();
  if (!uid || uid !== who) return;
  if (busy) {
    again = true;
    return;
  }
  busy = true;
  try {
    const { data, error } = await supabase().from('user_private').select('data').eq('user_id', uid).maybeSingle();
    if (error || who !== uid) return; // offline, or the table is not created yet: the device copy is used until next time
    const remote = clean(data?.data);
    state = merged(remote);
    agreed = remote;
    writeLocal();
    emit();
    if (sameChoices(state, remote)) return;
    const sent = state;
    const saved = await supabase().from('user_private').upsert({ user_id: uid, data: sent, updated_at: new Date().toISOString() });
    if (saved.error || who !== uid) return;
    agreed = sent;
    writeLocal();
  } catch {
    /* offline: kept on this device; sent when the connection or the person is back */
  } finally {
    busy = false;
    if (again) {
      again = false;
      scheduleSave();
    }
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
  [state, agreed] = [EMPTY, null];
  emit();
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('online', () => void syncNow());
  window.addEventListener('focus', () => void syncNow());
}

export function usePersonal(): Personal {
  const [p, setP] = useState<Personal>(state);
  useEffect(() => {
    const fn = () => setP(state);
    listeners.add(fn);
    listen();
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
  return { get: () => state, load: () => (listen(), ensureLoaded()), reset: () => ((loadedFor = null), (who = 'local'), (state = EMPTY), (agreed = null)) };
}
