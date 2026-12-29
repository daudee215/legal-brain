/** Nobody loses work when a session ends: what was never sent waits for the same person and chamber, and nobody else sees it. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePractice as seed } from '../fixtures/samplePractice';
import { mergeDocs } from '../../src/lib/cloud/merge';
import type { Half } from '../../src/lib/cloud/split';
import { flushSync, getSyncStatus, hasUnsyncedChanges, keptUnsent, resetPatchSupport, startSync, stopSync, uploadLocal, type Backend, type Kind } from '../../src/lib/cloud/sync';
import { bringPrivate, hasUnsyncedPrivate, privateLeftBehind, setPrivateBackend, type PrivateBackend, type PrivateRow } from '../../src/lib/privateData';
import { getDb, getMode, startFresh, updateDb } from '../../src/lib/store';
import type { Case, Role } from '../../src/types';

const kase = (id: string): Case => ({ ...structuredClone(seed.cases[0]), id, title: `Case ${id}` });
const titles = () => getDb().cases.map((c) => c.id).sort();
const saved = (h: Half) => ((h.cases as Case[]) ?? []).map((c) => c.id).sort();

/** One server with several people and chambers. `as` is who is signed in on this device: null = signed out, 'renewing' = login there but not renewable. */
function world() {
  const people: Record<string, Record<string, Role>> = { c1: { u1: 'senior', u2: 'senior' }, c2: { u1: 'senior' } };
  const row = (id: string): Record<Kind, { data: Half; version: number }> => ({
    data: { data: { cases: [kase(id)] }, version: 1 },
    billing: { data: {}, version: 1 },
  });
  const rows: Record<string, ReturnType<typeof row>> = { c1: row('A'), c2: row('B') };
  const w = { as: 'u1' as string | null | 'renewing', offline: false, rows, people, saves: 0, hold: null as Promise<void> | null, failKind: null as Kind | null };
  const net = () => {
    if (w.offline) throw new TypeError('Failed to fetch');
  };
  const role = (c: string) => (w.as ? people[c]?.[w.as] : undefined);
  const be: Backend = {
    async userId() {
      if (w.as === 'renewing') throw Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError' });
      return w.as;
    },
    async loadChamber(id) {
      net();
      return role(id) ? { id, name: `Chamber ${id}` } : null;
    },
    async loadMembers(id) {
      net();
      return role(id) ? Object.entries(people[id]).map(([user_id, r]) => ({ user_id, role: r, name: user_id, email: `${user_id}@example.com` })) : [];
    },
    async loadDoc(id, kind) {
      net();
      return role(id) ? structuredClone(rows[id][kind]) : null;
    },
    async saveDoc(id, kind, data, expected) {
      net();
      if (w.hold) await w.hold;
      if (w.failKind === kind) throw new TypeError('Failed to fetch');
      if (rows[id][kind].version !== expected) return -1;
      rows[id][kind] = { data: structuredClone(data), version: expected + 1 };
      w.saves++;
      return expected + 1;
    },
    listen: () => () => {},
  };
  return { w, be };
}

/** Close the tab and open it again: the engine is gone, the browser's storage stays. */
function reload() {
  const all = { ...window.localStorage };
  stopSync();
  window.localStorage.clear();
  for (const [k, v] of Object.entries(all)) window.localStorage.setItem(k, v);
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  resetPatchSupport();
});
afterEach(() => {
  stopSync();
  setPrivateBackend(null);
  vi.useRealTimers();
});

describe('a login that cannot be renewed', () => {
  it('is offline, not "removed": the saved copy stays on screen and later work is sent', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    reload();
    w.as = 'renewing';
    await startSync('c1', { backend: be, userId: 'u1' });
    expect(getMode()).toBe('cloud');
    expect(titles()).toEqual(['A']);
    expect(getSyncStatus()).toMatchObject({ status: 'offline', removed: false });

    updateDb((db) => void db.cases.push(kase('OFF')));
    await vi.advanceTimersByTimeAsync(3000);
    expect(hasUnsyncedChanges()).toBe(true); // also before the server has answered once
    w.as = 'u1';
    await vi.advanceTimersByTimeAsync(60_000);
    expect(saved(w.rows.c1.data.data)).toEqual(['A', 'OFF']);
    expect(getSyncStatus().status).toBe('saved');
  });

  it('nobody signed in is not "removed" either', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    reload();
    w.as = null;
    await startSync('c1', { backend: be, userId: 'u1' });
    expect(getSyncStatus().removed).toBe(false);
    expect(titles()).toEqual(['A']);
  });

  it('someone really removed is told so', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    delete w.people.c1.u1;
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(10);
    expect(getSyncStatus().removed).toBe(true);
  });
});

describe('work not yet sent when a session ends', () => {
  it('waits for the same person, who sends it by signing in again; a colleague’s newer work stays', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    w.offline = true;
    updateDb((db) => {
      db.cases.push(kase('MINE'));
      db.cases[0].title = 'Renamed by me';
    });
    await vi.advanceTimersByTimeAsync(800);
    stopSync(); // the login was ended from another device
    expect(getMode()).not.toBe('cloud');
    expect(window.localStorage.getItem('lb.cloud.cache.v1')).toBeNull();
    expect(keptUnsent('u1')).toMatchObject([{ chamberId: 'c1', chamber: 'Chamber c1' }]);

    // Someone else signs in on the same browser: their own copy, nothing of the first person's.
    w.offline = false;
    w.as = 'u2';
    await startSync('c1', { backend: be, userId: 'u2' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(titles()).toEqual(['A']);
    expect(getDb().cases[0].title).toBe('Case A');
    updateDb((db) => void db.cases.push(kase('THEIRS')));
    await vi.advanceTimersByTimeAsync(1000);
    stopSync();
    expect(keptUnsent('u2')).toEqual([]);

    w.as = 'u1';
    await startSync('c1', { backend: be, userId: 'u1' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved(w.rows.c1.data.data)).toEqual(['A', 'MINE', 'THEIRS']);
    expect((w.rows.c1.data.data.cases as Case[]).find((c) => c.id === 'A')!.title).toBe('Renamed by me');
    expect(keptUnsent()).toEqual([]);
  });

  it('a saved copy left by one person is never shown to the next', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    w.offline = true;
    updateDb((db) => void db.cases.push(kase('SECRET')));
    await vi.advanceTimersByTimeAsync(800);
    reload();
    w.as = 'u2';
    void startSync('c1', { backend: be, userId: 'u2' });
    expect(getMode()).not.toBe('cloud');
    expect(JSON.stringify(getDb())).not.toContain('SECRET');
    expect(keptUnsent('u1')).toHaveLength(1);
  });

  it('switching chamber keeps what was not sent, and never mixes the two', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    w.offline = true;
    updateDb((db) => void db.cases.push(kase('X')));
    await vi.advanceTimersByTimeAsync(800);
    w.offline = false;
    const opening = startSync('c2', { backend: be, userId: 'u1' });
    expect(getMode()).not.toBe('cloud'); // the old chamber is off the screen at once
    await opening;
    expect(titles()).toEqual(['B']);
    await startSync('c1', { backend: be, userId: 'u1' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved(w.rows.c1.data.data)).toEqual(['A', 'X']);
    expect(saved(w.rows.c2.data.data)).toEqual(['B']);
  });

  it('a delete that was not sent is still a delete', async () => {
    const { w, be } = world();
    (w.rows.c1.data.data.cases as Case[]).push(kase('OLD'));
    await startSync('c1', { backend: be, userId: 'u1' });
    w.offline = true;
    updateDb((db) => void (db.cases = db.cases.filter((c) => c.id !== 'OLD')));
    await vi.advanceTimersByTimeAsync(800);
    stopSync();
    w.offline = false;
    await startSync('c1', { backend: be, userId: 'u1' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved(w.rows.c1.data.data)).toEqual(['A']);
  });

  it('is found from a page that has not opened the chamber (log in, sign up, join)', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    w.offline = true;
    updateDb((db) => void db.cases.push(kase('Y')));
    await vi.advanceTimersByTimeAsync(800);
    const all = { ...window.localStorage };
    stopSync();
    window.localStorage.clear();
    expect(hasUnsyncedChanges()).toBe(false);
    for (const [k, v] of Object.entries(all)) window.localStorage.setItem(k, v);
    expect(hasUnsyncedChanges()).toBe(true);
    stopSync(); // signing out there
    expect(keptUnsent('u1')).toHaveLength(1);
    expect(window.localStorage.getItem('lb.cloud.cache.v1')).toBeNull();
  });
});

describe('flushing before sign-out', () => {
  it('waits for the save under way and sends what was typed meanwhile', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    let go = () => {};
    w.hold = new Promise<void>((r) => (go = r));
    updateDb((db) => void db.cases.push(kase('ONE')));
    await vi.advanceTimersByTimeAsync(800);
    updateDb((db) => void db.cases.push(kase('TWO')));
    const flushed = flushSync();
    w.hold = null;
    go();
    await flushed;
    expect(saved(w.rows.c1.data.data)).toEqual(['A', 'ONE', 'TWO']);
    expect(hasUnsyncedChanges()).toBe(false);
  });
});

describe('the saved copy and the copy it is compared with', () => {
  it('are kept only as a pair: a copy that could not be saved never reads as deletions', async () => {
    const { w, be } = world();
    await startSync('c1', { backend: be, userId: 'u1' });
    (w.rows.c1.data.data.cases as Case[]).push(kase('NEW'));
    w.rows.c1.data.version++;
    const real = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'lb.cloud.cache.v1') throw new DOMException('full', 'QuotaExceededError');
      real.call(this, k, v);
    });
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(10);
    full.mockRestore();
    reload();
    await startSync('c1', { backend: be, userId: 'u1' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved(w.rows.c1.data.data)).toEqual(['A', 'NEW']);
  });

  it('a record whose keys only came back in another order is not a change', () => {
    const base = { cases: [{ id: '1', a: 1, b: 2 }] };
    const local = { cases: [{ b: 2, a: 1, id: '1' }] };
    expect(mergeDocs(base, local, { cases: [] })).toEqual({ cases: [] });
  });
});

describe('copying this device’s practice into a new chamber', () => {
  it('can be finished after the connection dropped half way', async () => {
    startFresh();
    updateDb((db) => void db.cases.push(kase('MINE')));
    const { w, be } = world();
    w.rows.c1 = { data: { data: {}, version: 1 }, billing: { data: {}, version: 1 } };
    w.failKind = 'billing';
    await expect(uploadLocal('c1', { backend: be })).rejects.toThrow();
    expect(saved(w.rows.c1.data.data)).toEqual(['MINE']);
    w.failKind = null;
    await uploadLocal('c1', { backend: be });
    expect(w.rows.c1.billing.version).toBe(2);
    expect(saved(w.rows.c1.data.data)).toEqual(['MINE']);
  });

  it('still refuses a chamber that holds other work', async () => {
    startFresh();
    updateDb((db) => void db.cases.push(kase('MINE')));
    const { w, be } = world();
    w.rows.c1.data.version = 4;
    await expect(uploadLocal('c1', { backend: be })).rejects.toThrow(/already has data/);
    expect(saved(w.rows.c1.data.data)).toEqual(['A']);
  });
});

describe('private items after leaving a chamber', () => {
  function privateServer() {
    const rows = new Map<string, PrivateRow>();
    const net = { offline: false };
    const guard = () => {
      if (net.offline) throw new TypeError('Failed to fetch');
    };
    const be: PrivateBackend = {
      load: async (u, c) => (guard(), structuredClone(rows.get(`${u}.${c}`)) ?? null),
      save: async (u, c, r) => (guard(), void rows.set(`${u}.${c}`, structuredClone(r))),
      chambers: async (u) => (guard(), [...rows.keys()].filter((k) => k.startsWith(`${u}.`)).map((k) => k.split('.')[1])),
      remove: async (u, c) => (guard(), void rows.delete(`${u}.${c}`)),
    };
    return { rows, net, be };
  }

  it('can be brought into the next chamber; the old copy goes only once the server has the new one', async () => {
    const { w, be } = world();
    const priv = privateServer();
    setPrivateBackend(priv.be);
    await startSync('c1', { backend: be, userId: 'u1' });
    await vi.advanceTimersByTimeAsync(50);
    updateDb((db) => {
      db.cases.push({ ...kase('PRIV'), private: true });
      db.tasks.push({ id: 't1', title: 'Mine', caseId: 'A', assigneeId: 'u1', done: false, createdAt: '2026-12-01', private: true });
    });
    await vi.advanceTimersByTimeAsync(2000);
    expect(priv.rows.get('u1.c1')?.data.cases.map((c) => c.id)).toEqual(['PRIV']);
    delete w.people.c1.u1;
    stopSync();

    await startSync('c2', { backend: be, userId: 'u1' });
    await vi.advanceTimersByTimeAsync(2000);
    expect(titles()).toEqual(['B']);
    const [left] = await privateLeftBehind('u1', ['c2']);
    expect(left).toMatchObject({ chamberId: 'c1', items: 2 });

    priv.net.offline = true;
    await expect(Promise.all([bringPrivate(left), vi.advanceTimersByTimeAsync(10_000)])).rejects.toThrow();
    expect(priv.rows.has('u1.c1')).toBe(true);
    priv.net.offline = false;
    await Promise.all([bringPrivate(left), vi.advanceTimersByTimeAsync(10_000)]);
    expect(titles()).toEqual(['B', 'PRIV']);
    expect(getDb().tasks.find((t) => t.id === 't1')?.caseId).toBeUndefined(); // its case stayed in the old chamber
    expect(priv.rows.get('u1.c2')?.data.cases.map((c) => c.id)).toEqual(['PRIV']);
    expect(priv.rows.has('u1.c1')).toBe(false);
    expect(saved(w.rows.c2.data.data)).toEqual(['B']); // never in the shared copy
    expect(await privateLeftBehind('u1', ['c2'])).toEqual([]);
    expect(hasUnsyncedPrivate()).toBe(false);
  });
});
