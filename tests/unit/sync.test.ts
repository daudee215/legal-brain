import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePractice as seed, loadSamplePractice } from '../fixtures/samplePractice';
import type { Backend, Kind } from '../../src/lib/cloud/sync';
import { getSyncStatus, resetPatchSupport, startSync, stopSync, uploadLocal } from '../../src/lib/cloud/sync';
import { applyPatch, type HalfPatch } from '../../src/lib/cloud/patch';
import type { Half } from '../../src/lib/cloud/split';
import { getDb, getMode, startFresh, updateDb } from '../../src/lib/store';
import type { Case, Role } from '../../src/types';

const kase = (id: string): Case => ({ ...structuredClone(seed.cases[0]), id, title: `Case ${id}` });

/** In-memory stand-in for Supabase with the same versioning rules as save_chamber_doc. */
function fakeServer(role: Role) {
  const rows: Record<Kind, { data: Half; version: number }> = {
    data: { data: { cases: [kase('A')] }, version: 3 },
    billing: { data: { fees: [], expenses: [] }, version: 2 },
  };
  const calls: { kind: Kind; expected: number; result: number | 'error' }[] = [];
  const net = { offline: false };
  const guard = () => {
    if (net.offline) throw new TypeError('Failed to fetch');
  };
  const be: Backend = {
    userId: async () => 'u1',
    loadChamber: async () => (guard(), { id: 'c1', name: 'Khan & Associates' }),
    loadMembers: async () => (guard(), [{ user_id: 'u1', role, name: 'Ayesha Khan', email: 'a@example.com' }]),
    loadDoc: async (_c, kind) => {
      guard();
      if (kind === 'billing' && role !== 'senior') return null;
      return structuredClone(rows[kind]);
    },
    saveDoc: async (_c, kind, data, expected) => {
      if (net.offline) {
        calls.push({ kind, expected, result: 'error' });
        throw new TypeError('Failed to fetch');
      }
      if (kind === 'billing' && role !== 'senior') throw new Error('only a senior can change fees');
      if (rows[kind].version !== expected) {
        calls.push({ kind, expected, result: -1 });
        return -1;
      }
      rows[kind] = { data: structuredClone(data), version: expected + 1 };
      calls.push({ kind, expected, result: expected + 1 });
      return expected + 1;
    },
    listen: () => () => {},
  };
  /** Another member saves directly on the server. */
  const otherSaves = (kind: Kind, fn: (d: Half) => void) => {
    const d = structuredClone(rows[kind].data);
    fn(d);
    rows[kind] = { data: d, version: rows[kind].version + 1 };
  };
  return { be, rows, calls, net, otherSaves };
}

const ids = (h: Half) => (h.cases as Case[]).map((c) => c.id).sort();

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  loadSamplePractice();
});
afterEach(() => {
  stopSync();
  vi.useRealTimers();
});

describe('cloud sync', () => {
  it('loads the server copy into cloud mode', async () => {
    const srv = fakeServer('senior');
    await startSync('c1', { backend: srv.be });
    expect(getMode()).toBe('cloud');
    expect(getDb().cases.map((c) => c.id)).toEqual(['A']);
    expect(getDb().me).toMatchObject({ id: 'u1', role: 'senior' });
    expect(getSyncStatus().status).toBe('saved');
  });

  it('on a version conflict it merges with the newer server copy and retries', async () => {
    const srv = fakeServer('senior');
    await startSync('c1', { backend: srv.be });
    updateDb((db) => void db.cases.push(kase('L')));
    srv.otherSaves('data', (d) => void (d.cases as Case[]).push(kase('R')));

    await vi.advanceTimersByTimeAsync(800);

    expect(srv.calls.map((c) => c.result)).toEqual([-1, 5]);
    expect(ids(srv.rows.data.data)).toEqual(['A', 'L', 'R']);
    expect(getDb().cases.map((c) => c.id).sort()).toEqual(['A', 'L', 'R']);
    expect(getSyncStatus().status).toBe('saved');
  });

  it('pushes only the half that changed (debounced)', async () => {
    const srv = fakeServer('senior');
    await startSync('c1', { backend: srv.be });
    updateDb((db) => void db.cases.push(kase('X')));
    updateDb((db) => void db.cases.push(kase('Y')));
    await vi.advanceTimersByTimeAsync(300);
    expect(srv.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(srv.calls.map((c) => c.kind)).toEqual(['data']);
    expect(ids(srv.rows.data.data)).toEqual(['A', 'X', 'Y']);
  });

  it('a junior never pushes billing and never receives it', async () => {
    const srv = fakeServer('junior');
    await startSync('c1', { backend: srv.be });
    expect(getDb().fees).toEqual([]);
    updateDb((db) => {
      db.cases.push(kase('J'));
      db.fees.push({ caseId: 'J', agreed: 50000, payments: [] } as unknown as (typeof db.fees)[number]);
    });
    await vi.advanceTimersByTimeAsync(800);
    expect(srv.calls.map((c) => c.kind)).toEqual(['data']);
    expect(srv.rows.billing.version).toBe(2);
    expect(getSyncStatus().status).toBe('saved');
  });

  it('offline: keeps the edit on this device and pushes it when back online', async () => {
    const srv = fakeServer('senior');
    await startSync('c1', { backend: srv.be });
    srv.net.offline = true;
    updateDb((db) => void db.cases.push(kase('OFF')));
    await vi.advanceTimersByTimeAsync(800);

    expect(getSyncStatus().status).toBe('offline');
    expect(JSON.stringify({ ...window.localStorage })).toContain('Case OFF');
    expect(ids(srv.rows.data.data)).toEqual(['A']);

    srv.net.offline = false;
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(10);
    expect(ids(srv.rows.data.data)).toEqual(['A', 'OFF']);
    expect(getSyncStatus().status).toBe('saved');
  });

  it('offline across a reload: unsynced edits kept on the device are merged and pushed on the next start', async () => {
    const srv = fakeServer('senior');
    await startSync('c1', { backend: srv.be });
    srv.net.offline = true;
    updateDb((db) => void db.cases.push(kase('KEEP')));
    await vi.advanceTimersByTimeAsync(800);
    // "Reload": engine state is gone, what the browser keeps stays on the device.
    const kept = { ...window.localStorage };
    stopSync();
    for (const [k, v] of Object.entries(kept)) window.localStorage.setItem(k, v);
    srv.otherSaves('data', (d) => void (d.cases as Case[]).push(kase('R')));
    srv.net.offline = false;
    await startSync('c1', { backend: srv.be });
    await vi.advanceTimersByTimeAsync(10);
    expect(ids(srv.rows.data.data)).toEqual(['A', 'KEEP', 'R']);
  });

  it('uploadLocal copies this device’s own practice into a new chamber', async () => {
    startFresh();
    updateDb((db) => void db.cases.push(kase('MINE')));
    const srv = fakeServer('senior');
    srv.rows.data = { data: {}, version: 1 };
    srv.rows.billing = { data: {}, version: 1 };
    await uploadLocal('c1', { backend: srv.be });
    expect(ids(srv.rows.data.data)).toEqual(['MINE']);
    expect(srv.rows.billing.version).toBe(2);
  });

  it('what belonged to the person of this device belongs to their account in the new chamber', async () => {
    startFresh();
    updateDb((db) => {
      db.cases.push({ ...kase('MINE'), assignedTo: ['me'], work: [{ id: 'w', date: '2026-12-01', minutes: 30, note: 'Drafting', by: 'me' }] });
      db.tasks.push({ id: 't', title: 'File the reply', assigneeId: 'me', done: false, createdAt: '2026-12-01T09:00:00Z' });
      db.diary.push({ id: 'd', date: '2026-12-01', authorId: 'me', text: 'Note' });
    });
    window.localStorage.setItem('lb.auth', JSON.stringify({ access_token: 'a.e30.c', refresh_token: 'r', user: { id: 'u1' } }));
    const srv = fakeServer('senior');
    srv.rows.data = { data: {}, version: 1 };
    srv.rows.billing = { data: {}, version: 1 };
    await uploadLocal('c1', { backend: srv.be });
    expect(srv.rows.data.data).toMatchObject({ cases: [{ assignedTo: ['u1'], work: [{ by: 'u1' }] }], tasks: [{ assigneeId: 'u1' }], diary: [{ authorId: 'u1' }] });
    // Run again after a lost answer: the copy already there is the same one.
    await expect(uploadLocal('c1', { backend: srv.be })).resolves.toBeTruthy();
    // The practice on this device itself is left as it was.
    expect(getDb().tasks[0].assigneeId).toBe('me');
  });
});


describe('role rules in sync', () => {
  it('a clerk\u2019s forbidden edit is undone and never sent, while an allowed one is saved', async () => {
    const srv = fakeServer('clerk');
    await startSync('c1', { backend: srv.be });
    updateDb((db) => {
      db.cases.push(kase('NEW'));
      db.diary.push({ id: 'd1', date: '2026-11-24T10:00:00Z', text: 'Spoke to client', authorId: 'u1' });
    });
    await vi.advanceTimersByTimeAsync(800);

    expect(ids(srv.rows.data.data)).toEqual(['A']);
    expect((srv.rows.data.data.diary as unknown[]).length).toBe(1);
    expect(getDb().cases.map((c) => c.id)).toEqual(['A']);
    expect(getSyncStatus().undone).toEqual([]);
    expect(getSyncStatus().cases).toEqual([{ id: 'NEW', title: 'Case NEW', why: 'gone' }]);
    expect(getSyncStatus().status).toBe('saved');
  });
});

/** The fake server, plus save_chamber_patch (or, with `missing`, a server that has not got it yet). */
function patchServer(missing = false) {
  const srv = fakeServer('senior');
  const patches: { kind: Kind; patch: HalfPatch; result: number }[] = [];
  srv.be.savePatch = async (_c, kind, patch, expected) => {
    if (missing) throw Object.assign(new Error('Could not find the function public.save_chamber_patch'), { code: 'PGRST202' });
    if (srv.rows[kind].version !== expected) {
      patches.push({ kind, patch, result: -1 });
      return -1;
    }
    srv.rows[kind] = { data: applyPatch(srv.rows[kind].data, structuredClone(patch)), version: expected + 1 };
    patches.push({ kind, patch, result: expected + 1 });
    return expected + 1;
  };
  return { ...srv, patches };
}

describe('cloud sync: patch saves', () => {
  beforeEach(() => resetPatchSupport());

  it('sends only the changed case of a big chamber', async () => {
    const srv = patchServer();
    srv.rows.data.data = { cases: Array.from({ length: 60 }, (_, i) => kase(`K${i}`)) };
    await startSync('c1', { backend: srv.be });
    updateDb((db) => void (db.cases[30].title = 'Renamed'));
    await vi.advanceTimersByTimeAsync(800);
    expect(srv.calls).toHaveLength(0);
    expect(srv.patches).toHaveLength(1);
    expect(srv.patches[0].patch).toEqual({ cases: { put: [expect.objectContaining({ id: 'K30', title: 'Renamed' })], del: [] } });
    expect((srv.rows.data.data.cases as Case[])[30].title).toBe('Renamed');
    expect(getSyncStatus().status).toBe('saved');
  });

  it('falls back to whole saves on a server without patch saves, and stops trying them', async () => {
    const srv = patchServer(true);
    srv.rows.data.data = { cases: Array.from({ length: 20 }, (_, i) => kase(`K${i}`)) };
    await startSync('c1', { backend: srv.be });
    updateDb((db) => void (db.cases[3].title = 'One'));
    await vi.advanceTimersByTimeAsync(800);
    updateDb((db) => void (db.cases[4].title = 'Two'));
    await vi.advanceTimersByTimeAsync(800);
    expect(srv.calls.map((c) => c.result)).toEqual([4, 5]);
    expect((srv.rows.data.data.cases as Case[]).map((c) => c.title).slice(3, 5)).toEqual(['One', 'Two']);
    expect(getSyncStatus().status).toBe('saved');
  });

  it('a patch that clashes with someone else\'s save is merged and sent again', async () => {
    const srv = patchServer();
    srv.rows.data.data = { cases: Array.from({ length: 20 }, (_, i) => kase(`K${i}`)) };
    await startSync('c1', { backend: srv.be });
    updateDb((db) => void (db.cases[1].title = 'Mine'));
    srv.otherSaves('data', (d) => void ((d.cases as Case[])[2].title = 'Theirs'));
    await vi.advanceTimersByTimeAsync(800);
    expect(srv.patches.map((p) => p.result)).toEqual([-1, 5]);
    const titles = (srv.rows.data.data.cases as Case[]).map((c) => c.title);
    expect(titles.slice(1, 3)).toEqual(['Mine', 'Theirs']);
    expect(getDb().cases.map((c) => c.title).slice(1, 3)).toEqual(['Mine', 'Theirs']);
  });
});
