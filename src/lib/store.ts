/**
 * The practice's data: on this device (localStorage) when not signed in, or the chamber's cloud copy.
 *
 * - "new" mode: nothing saved yet; reads return an empty practice (plus the reference library).
 * - "mine" mode: the first edit saves the practice on this device; from then on that copy is the truth.
 * - "cloud" mode: signed in to a chamber (see lib/cloud/sync.ts).
 *
 * All reads go through repo.ts (which calls getDb()); all writes go through updateDb().
 */
import { courts, statutes, templates } from '../data/library';
import type { Db, Member } from '../types';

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
  };
}
/** One empty-practice object for every read until something is saved (React compares by reference). */
let fresh: Db | null = null;
const emptyPractice = (): Db => (fresh ??= newPractice());

/** When signed in to a chamber, the cloud copy replaces the device copy (see lib/cloud/sync.ts). */
let cloud: { db: Db; onLocalChange: (db: Db) => void } | null = null;
const CLOUD_CACHE = 'lb.cloud.cache.v1';

export function enterCloud(db: Db, onLocalChange: (db: Db) => void) {
  cloud = { db, onLocalChange };
  cacheCloud(db);
  listeners.forEach((fn) => fn());
}
/** A newer copy arrived from the server (or a merge finished): show it without pushing it back. */
export function applyRemote(db: Db) {
  if (!cloud) return;
  cloud.db = db;
  cacheCloud(db);
  listeners.forEach((fn) => fn());
}
export function leaveCloud() {
  cloud = null;
  try {
    window.localStorage.removeItem(CLOUD_CACHE);
  } catch {
    /* ignore */
  }
  listeners.forEach((fn) => fn());
}
/** Last cloud copy on this device, so the app opens instantly (and offline) before the server answers. */
export function readCloudCache(): Db | null {
  try {
    const raw = window.localStorage.getItem(CLOUD_CACHE);
    return raw ? upgrade(JSON.parse(raw) as Db) : null;
  } catch {
    return null;
  }
}
function cacheCloud(db: Db) {
  try {
    window.localStorage.setItem(CLOUD_CACHE, JSON.stringify(db));
  } catch {
    /* storage full: the server copy is the truth anyway */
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
 * Courts are reference data shipped with the app: courts added in a later release are appended.
 */
function upgrade(saved: Db): Db {
  // Saves from older releases also carried sample judgments and news, which are no longer part of the app.
  const db = { ...saved } as Db & { judgments?: unknown; news?: unknown };
  delete db.judgments;
  delete db.news;
  const have = db.courts ?? [];
  return {
    ...db,
    courts: [...have, ...courts.filter((sc) => !have.some((c) => c.id === sc.id))],
    statutes: db.statutes ?? [...statutes],
    templates: db.templates ?? [...templates],
    fees: db.fees ?? [],
    tasks: db.tasks ?? [],
    deadlines: db.deadlines ?? [],
    precedents: db.precedents ?? [],
    expenses: db.expenses ?? [],
    settings: db.settings ?? [],
  };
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
  if (cloud) return cloud.db;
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
    cacheCloud(db);
    listeners.forEach((fn) => fn());
    cloud.onLocalChange(db);
    return;
  }
  const raw = JSON.stringify({ v: 1, mode: 'mine', savedAt: new Date().toISOString(), db } satisfies Saved);
  if (hasStorage()) {
    try {
      window.localStorage.setItem(KEY, raw);
    } catch {
      throw new Error('This device is out of storage space for Wakeel Pro. Export a backup and remove old files.');
    }
  }
  cache = { raw, db };
  listeners.forEach((fn) => fn());
}

/** Apply an edit to a copy of the current data and save it. The callback may mutate its argument. */
export function updateDb(fn: (db: Db) => void | Db): Db {
  const draft = structuredClone(getDb());
  const next = fn(draft) ?? draft;
  save(next);
  return next;
}

/**
 * Remove every case, client, diary entry, fee, task and file record; the reference library stays.
 * On this device it is a brand-new empty practice; in a cloud chamber the chamber and its members stay.
 */
export function startFresh() {
  const base = getDb();
  save(cloud ? { ...newPractice(), chamber: base.chamber, me: base.me, settings: base.settings } : newPractice());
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
  save(upgrade(db));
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
