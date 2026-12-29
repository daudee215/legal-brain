/** Files (PDFs, photos) and signing out: what exists only on this device stays, what the server has goes, for every person using the browser. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const idb = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  return { files: new Map<string, unknown>(), text: new Map<string, unknown>() };
});
vi.mock('idb-keyval', () => {
  type M = Map<string, unknown>;
  return {
    createStore: (_db: string, name: 'files' | 'text') => idb[name],
    get: async (k: string, s: M) => s.get(k),
    set: async (k: string, v: unknown, s: M) => void s.set(k, v),
    del: async (k: string, s: M) => void s.delete(k),
    delMany: async (ks: string[], s: M) => ks.forEach((k) => s.delete(k)),
    keys: async (s: M) => [...s.keys()],
    clear: async (s: M) => s.clear(),
  };
});

import { samplePractice as seed } from '../fixtures/samplePractice';
import { signOut } from '../../src/lib/cloud/chamber';
import { forgetAccount, forgetMovedCopy, forgetUnlistedFiles } from '../../src/lib/cloud/forgetOnSignOut';
import type { Half } from '../../src/lib/cloud/split';
import { MAX_FILE_BYTES, pendingOps, retryPending, setFileBackends, uploadLocalFiles, uploadState, watchPendingUploads, type RemoteFiles } from '../../src/lib/cloud/storage';
import { getSyncStatus, resetPatchSupport, setBackend, startSync, stopSync, type Backend, type Kind } from '../../src/lib/cloud/sync';
import { removeDocument, saveDocument, setDocText } from '../../src/lib/docText';
import { getFile } from '../../src/lib/files';
import { setPrivateBackend, type PrivateBackend, type PrivateRow } from '../../src/lib/privateData';
import { getDb, getMode, startFresh, updateDb } from '../../src/lib/store';
import type { Case, DocFile, Role } from '../../src/types';

const QUEUE = 'lb.files.pending.v1';
const kase = (id: string): Case => ({ ...structuredClone(seed.cases[0]), id, title: `Case ${id}` });
const pdf = (s = '%PDF') => new Blob([s], { type: 'application/pdf' });
const row = (name: string) => getDb().docs.find((d) => d.name === name)!;
const here = async (d: DocFile) => !!(await getFile(d.blobKey!));
const logIn = (id: string) =>
  window.localStorage.setItem('lb.auth', JSON.stringify({ access_token: 'x.y.z', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id, email: `${id}@example.com` } }));

/** One chamber server: rows, private rows and stored files. u1 and u2 are in c1, u2 also in c2. */
let srv: ReturnType<typeof server>;
function server() {
  const people: Record<string, Record<string, Role>> = { c1: { u1: 'senior', u2: 'senior' }, c2: { u2: 'senior' } };
  const doc = (): Record<Kind, { data: Half; version: number }> => ({ data: { data: { cases: [kase('A')] }, version: 1 }, billing: { data: {}, version: 1 } });
  const s = {
    as: 'u1',
    offline: false,
    /** Uploads fail while everything else works (weak signal, or a refusal). */
    uploads: 'ok' as 'ok' | 'drop' | 'refuse',
    rows: { c1: doc(), c2: doc() } as Record<string, ReturnType<typeof doc>>,
    priv: new Map<string, PrivateRow>(),
    /** The private store answers a little later than the chamber does. */
    slowPrivate: 0,
    objects: new Map<string, Blob>(),
    tries: 0,
  };
  const net = () => {
    if (s.offline) throw new TypeError('Failed to fetch');
  };
  const inIt = (c: string) => people[c]?.[s.as];
  const be: Backend = {
    userId: async () => s.as,
    loadChamber: async (id) => (net(), inIt(id) ? { id, name: `Chamber ${id}` } : null),
    loadMembers: async (id) => (net(), inIt(id) ? Object.entries(people[id]).map(([user_id, role]) => ({ user_id, role, name: user_id, email: '' })) : []),
    loadDoc: async (id, kind) => (net(), inIt(id) ? structuredClone(s.rows[id][kind]) : null),
    saveDoc: async (id, kind, data, expected) => {
      net();
      if (s.rows[id][kind].version !== expected) return -1;
      s.rows[id][kind] = { data: structuredClone(data), version: expected + 1 };
      return expected + 1;
    },
    listen: () => () => {},
  };
  const priv: PrivateBackend = {
    load: async (u, c) => {
      if (s.slowPrivate) await new Promise((r) => setTimeout(r, s.slowPrivate));
      net();
      return structuredClone(s.priv.get(`${u}.${c}`)) ?? null;
    },
    save: async (u, c, r) => (net(), void s.priv.set(`${u}.${c}`, structuredClone(r))),
  };
  const remote: RemoteFiles = {
    upload: async (path, blob) => {
      s.tries++;
      net();
      if (s.uploads === 'drop') throw new TypeError('Failed to fetch');
      if (s.uploads === 'refuse') throw Object.assign(new Error('new row violates row-level security policy'), { statusCode: '403' });
      s.objects.set(path, blob);
    },
    download: async (path) => {
      net();
      const b = s.objects.get(path);
      if (!b) throw Object.assign(new Error('Object not found'), { statusCode: '404' });
      return b;
    },
    remove: async (path) => (net(), void s.objects.delete(path)),
  };
  return Object.assign(s, { be, private: priv, remote });
}

let stopWatching = () => {};
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** What the app does when someone opens a chamber: start syncing and send files that wait. */
async function open(chamberId: string, userId: string) {
  srv.as = userId;
  logIn(userId);
  await startSync(chamberId, { userId });
  stopWatching = watchPendingUploads();
  await wait(10);
}
async function leave() {
  stopWatching();
  await Promise.all([signOut(), wait(20_000)]);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }));
  window.localStorage.clear();
  idb.files.clear();
  idb.text.clear();
  resetPatchSupport();
  srv = server();
  setBackend(srv.be);
  setPrivateBackend(srv.private);
  setFileBackends({ remote: srv.remote });
});
afterEach(() => {
  stopWatching();
  stopSync();
  setBackend(null);
  setPrivateBackend(null);
  setFileBackends({});
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const save = (name: string, over: { private?: boolean } = {}, body?: string) => saveDocument(pdf(body), name, { folder: 'Orders', uploadedBy: 'me', ...over });

describe('signing out', () => {
  it('keeps the files of the practice saved only on this device, with their search text, and removes the chamber’s', async () => {
    startFresh();
    const mine = await save('Sale deed.pdf');
    await setDocText(mine.blobKey!, ['sale deed']);
    await open('c1', 'u1'); // joined by invite: nothing was copied up
    const theirs = await save('Chamber order.pdf');
    await setDocText(theirs.blobKey!, ['order']);
    await wait(2000);
    expect(row('Chamber order.pdf').storagePath).toBeTruthy();
    await leave();
    expect(getMode()).toBe('mine');
    expect(row('Sale deed.pdf')).toBeTruthy();
    expect(await here(mine)).toBe(true);
    expect(await here(theirs)).toBe(false);
    expect([...idb.text.keys()]).toEqual([`text:${mine.blobKey}`]);
  });

  it('keeps a file over 25 MB that was "kept on this device only", also after someone else signs out here', async () => {
    startFresh();
    const small = await save('Small.pdf');
    const big = await save('Paper book.pdf');
    idb.files.set(big.blobKey!, { size: MAX_FILE_BYTES + 1, type: 'application/pdf' });
    logIn('u1');
    const r = await uploadLocalFiles('c1', getDb().docs);
    expect(r.tooBig).toEqual(['Paper book.pdf']);
    const docs = getDb().docs.map((d) => ({ ...d, ...r.paths[d.id] }));
    srv.rows.c1.data.data.docs = docs;
    startFresh(); // the device's own copy of the practice was cleared since
    await open('c1', 'u1');
    await leave();
    expect(await here(big)).toBe(true);
    expect(await here(small)).toBe(false); // the server has this one
    await open('c2', 'u2');
    await leave();
    expect(await here(big)).toBe(true);
  });

  it('deletes no file when the practice saved on this device cannot be read', async () => {
    startFresh();
    const mine = await save('Only copy.pdf');
    window.localStorage.setItem('lb.db.v1', window.localStorage.getItem('lb.db.v1')!.slice(0, -5));
    await open('c1', 'u1');
    await leave();
    expect(await here(mine)).toBe(true);
    // Nor once something new has been written: the damaged practice is still there to be mended.
    updateDb((db) => void (db.chamber.name = 'New start'));
    await open('c1', 'u1');
    await leave();
    expect(await here(mine)).toBe(true);
  });

  it('after "Start fresh" the uploaded files can be cleared too, except what still has to be sent', async () => {
    await open('c1', 'u1');
    srv.uploads = 'drop';
    const waiting = await save('Waiting.pdf');
    await wait(2000);
    await leave();
    startFresh();
    const mine = await save('Client file.pdf');
    await setDocText(mine.blobKey!, ['client secret']);
    startFresh();
    await forgetUnlistedFiles();
    expect(await here(mine)).toBe(false);
    expect([...idb.text.keys()]).not.toContain(`text:${mine.blobKey}`);
    expect(await here(waiting)).toBe(true);
  });

  it('removing the old copy of a moved practice takes its files, but not while the chamber that has them is open', async () => {
    startFresh();
    const moved = await save('Moved.pdf');
    logIn('u1');
    srv.rows.c1.data.data.docs = getDb().docs.map((d) => ({ ...d, storagePath: 'c1/x-Moved.pdf' }));
    await open('c1', 'u1');
    await forgetMovedCopy();
    expect(getMode()).toBe('cloud');
    expect(await here(moved)).toBe(true);
    await leave();
    expect(getMode()).toBe('new');
    expect(await here(moved)).toBe(false);
  });

  it.each([
    ['an upload', { op: 'upload', chamberId: 'gone', docId: 'dx', userId: 'u9', blobKey: 'file_stuck' }],
    ['an upload noted by an older version', { op: 'upload', chamberId: 'gone', docId: 'dx' }],
    ['a delete', { op: 'delete', chamberId: 'gone', path: 'gone/dx-a.pdf' }],
  ])('%s that never finishes keeps at most its own file, not every client document', async (_what, op) => {
    window.localStorage.setItem(QUEUE, JSON.stringify([op]));
    idb.files.set('file_stuck', pdf());
    await open('c1', 'u1');
    const d = await save('Client order.pdf');
    await setDocText(d.blobKey!, ['order']);
    await wait(2000);
    await leave();
    expect(await here(d)).toBe(false);
    expect(idb.text.size).toBe(0);
    if (op.op === 'upload') expect(idb.files.has('file_stuck')).toBe(true);
  });

  it('keeps a file still waiting to upload and sends it when its owner is back', async () => {
    await open('c1', 'u1');
    srv.uploads = 'drop';
    const d = await save('Waiting.pdf');
    await wait(2000);
    await leave();
    expect(await here(d)).toBe(true);
    srv.uploads = 'ok';
    await open('c1', 'u1');
    await wait(3000);
    expect(row('Waiting.pdf').storagePath).toBeTruthy();
    await leave();
    expect(await here(d)).toBe(false);
  });
});

describe('a private file still waiting to upload', () => {
  const privateFileWaiting = async () => {
    await open('c1', 'u1');
    await wait(1000);
    srv.uploads = 'drop';
    const d = await save('Law book.pdf', { private: true });
    await wait(3000);
    expect(srv.priv.get('u1.c1')?.data.docs).toHaveLength(1);
    await leave();
    srv.uploads = 'ok';
    srv.slowPrivate = 500;
    return d;
  };

  it('is still sent at the next sign-in, although the private items load after the chamber', async () => {
    const d = await privateFileWaiting();
    await open('c1', 'u1');
    await wait(5000);
    expect(row('Law book.pdf').storagePath).toBe(`users/u1/${d.id}-Law_book.pdf`);
    expect(pendingOps()).toEqual([]);
    expect(await srv.objects.get(`users/u1/${d.id}-Law_book.pdf`)!.text()).toBe('%PDF');
  });

  it('is not dropped, shown or sent by a colleague who uses the same computer in between', async () => {
    const d = await privateFileWaiting();
    await open('c1', 'u2');
    await wait(5000);
    expect(row('Law book.pdf')).toBeUndefined();
    await leave();
    expect(await here(d)).toBe(true);
    expect(srv.objects.size).toBe(0);
    await open('c1', 'u1');
    await wait(5000);
    expect([...srv.objects.keys()]).toEqual([`users/u1/${d.id}-Law_book.pdf`]);
  });

  it.each([undefined, 'c1/made-up.pdf'])('is not sent or deleted by a colleague either when a shared row uses its id (stored at %s)', async (storagePath) => {
    const d = await privateFileWaiting();
    const half = srv.rows.c1.data;
    half.data = { ...half.data, docs: [{ id: d.id, name: 'order.pdf', folder: 'Orders', sizeKb: 1, uploadedOn: '2026-12-01', uploadedBy: 'u2', blobKey: d.blobKey, storagePath }] };
    half.version++;
    await open('c1', 'u2');
    await wait(5000);
    expect(srv.objects.size).toBe(0);
    expect(pendingOps()).toMatchObject([{ docId: d.id, userId: 'u1' }]);
    await leave();
    expect(await here(d)).toBe(true);
  });

  it('is found again when an older version of the app had already dropped it from the queue', async () => {
    const d = await privateFileWaiting();
    window.localStorage.removeItem(QUEUE);
    await open('c1', 'u1');
    await wait(5000);
    expect(row('Law book.pdf').storagePath).toBeTruthy();
    expect(await here(d)).toBe(true);
  });
});

describe('private items of someone else on the same computer', () => {
  it('that were never sent survive another person’s sign-out; sent ones go', async () => {
    await open('c1', 'u1');
    await wait(1000);
    srv.offline = true;
    updateDb((db) => void db.cases.push({ ...kase('PRIV'), private: true }));
    await wait(2000);
    await leave();
    expect(Object.keys(window.localStorage)).toContain('lb.priv.v1.u1.c1');
    srv.offline = false;
    await open('c2', 'u2');
    await wait(1000);
    updateDb((db) => void db.cases.push({ ...kase('OTHER'), private: true }));
    await wait(3000);
    await leave();
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith('lb.priv.'))).toEqual(['lb.priv.v1.u1.c1']);
    await open('c1', 'u1');
    await wait(3000);
    expect(srv.priv.get('u1.c1')?.data.cases.map((c) => c.id)).toEqual(['PRIV']);
  });
});

it('a private copy that cannot be read stays when someone signs out', async () => {
  window.localStorage.setItem('lb.priv.v1.u9.c1', '{"local":{"cas');
  await open('c1', 'u1');
  await leave();
  expect(window.localStorage.getItem('lb.priv.v1.u9.c1')).toBe('{"local":{"cas');
});

describe('deleting a document', () => {
  const shared = async () => {
    await open('c1', 'u1');
    await save('Order.pdf');
    await wait(2000);
    expect(srv.objects.size).toBe(1);
    return row('Order.pdf');
  };
  /** A colleague files the document under a case, on another device. */
  const colleagueEdits = (id: string) => {
    const half = srv.rows.c1.data;
    half.data = { ...half.data, docs: (half.data.docs as DocFile[]).map((d) => (d.id === id ? { ...d, caseId: 'A' } : d)) };
    half.version++;
  };

  it('removes the stored file once the deletion has been saved', async () => {
    const d = await shared();
    await removeDocument(d);
    expect(srv.objects.size).toBe(1); // not before the server has accepted it
    await wait(5000);
    expect(srv.rows.c1.data.data.docs).toEqual([]);
    expect(srv.objects.size).toBe(0);
    expect(pendingOps()).toEqual([]);
  });

  it('keeps the stored file when the document comes back because a colleague was working on it', async () => {
    const d = await shared();
    srv.offline = true;
    await removeDocument(d);
    colleagueEdits(d.id);
    await wait(2000);
    srv.offline = false;
    window.dispatchEvent(new Event('online'));
    await wait(5000);
    expect(row('Order.pdf')).toMatchObject({ caseId: 'A', storagePath: d.storagePath });
    expect(srv.objects.has(d.storagePath!)).toBe(true);
    expect(pendingOps()).toEqual([]);
  });

  it('is finished after signing out and in again, and a colleague in between does not cancel it', async () => {
    const d = await shared();
    srv.offline = true;
    await removeDocument(d);
    await wait(1000);
    await leave();
    srv.offline = false;
    await open('c1', 'u2');
    await wait(5000);
    expect(row('Order.pdf')).toBeTruthy(); // the deletion has not been sent yet
    expect(srv.objects.size).toBe(1);
    await leave();
    await open('c1', 'u1');
    await wait(5000);
    expect(srv.rows.c1.data.data.docs).toEqual([]);
    expect(srv.objects.size).toBe(0);
  });

  it('in the chamber leaves this device’s own copy of the practice whole', async () => {
    startFresh();
    const mine = await save('Deed.pdf');
    logIn('u1');
    const r = await uploadLocalFiles('c1', getDb().docs);
    srv.rows.c1.data.data.docs = getDb().docs.map((d) => ({ ...d, ...r.paths[d.id] }));
    await open('c1', 'u1');
    await removeDocument(row('Deed.pdf'));
    await wait(5000);
    await leave();
    expect(row('Deed.pdf')).toBeTruthy();
    expect(await here(mine)).toBe(true);
  });
});

describe('an upload that failed while the app stays open', () => {
  it('is tried again by itself, with growing waits, and when the app is looked at again', async () => {
    await open('c1', 'u1');
    srv.uploads = 'drop';
    await save('Weak signal.pdf');
    await wait(60_000);
    const minute = srv.tries;
    expect(minute).toBeGreaterThan(2);
    expect(minute).toBeLessThan(8);
    await wait(3_600_000);
    expect(srv.tries).toBeLessThan(30);
    srv.uploads = 'ok';
    window.dispatchEvent(new Event('focus'));
    await wait(100);
    expect(row('Weak signal.pdf').storagePath).toBeTruthy();
    expect(getSyncStatus().status).not.toBe('error');
  });

  it('stops being tried when the server refuses it, says why, and stays on this device', async () => {
    await open('c1', 'u1');
    srv.uploads = 'refuse';
    const d = await save('No right.pdf');
    await wait(3_600_000);
    expect(srv.tries).toBe(1);
    expect(uploadState(row('No right.pdf'))).toMatchObject({ state: 'pending', refused: true, error: expect.stringMatching(/not allowed/) });
    expect(await here(d)).toBe(true);
  });

  it('is not tried any more after signing out', async () => {
    await open('c1', 'u1');
    srv.uploads = 'drop';
    await save('Left.pdf');
    await leave();
    const n = srv.tries;
    await wait(3_600_000);
    expect(srv.tries).toBe(n);
  });
});

describe('a made-up document row cannot pull a private file out', () => {
  const setup = async (forge: (mine: DocFile) => Partial<DocFile>) => {
    await open('c1', 'u1');
    await wait(1000);
    const mine = await save('Secret.pdf', { private: true }, 'SECRET');
    await wait(3000);
    const priv = row('Secret.pdf');
    expect(priv.storagePath).toBe(`users/u1/${mine.id}-Secret.pdf`);
    const half = srv.rows.c1.data;
    half.data = { ...half.data, docs: [{ id: 'forged1', name: 'order.pdf', folder: 'Orders', sizeKb: 1, uploadedOn: '2026-12-01', uploadedBy: 'u2', ...forge(priv) }] };
    half.version++;
    window.dispatchEvent(new Event('focus'));
    await wait(10_000);
    await retryPending();
    expect(getDb().docs.map((d) => d.id).sort()).toEqual([mine.id, 'forged1'].sort());
    return priv;
  };

  it.each<[string, (mine: DocFile) => Partial<DocFile>]>([
    ['its path', (m) => ({ storagePath: m.storagePath })],
    ['its bytes on this device', (m) => ({ storagePath: 'users/u1/forged1-order.pdf', blobKey: m.blobKey })],
    ['its bytes, as if waiting to upload', (m) => ({ blobKey: m.blobKey })],
  ])('by naming %s', async (_what, forge) => {
    const priv = await setup(forge);
    expect([...srv.objects.keys()]).toEqual([priv.storagePath]);
  });
});

describe('after the account is deleted', () => {
  it('this device forgets that person, and keeps its own practice and other people’s waiting work', async () => {
    startFresh();
    updateDb((db) => void db.cases.push(kase('OWN')));
    const own = await save('Own.pdf');
    window.localStorage.setItem('lb.priv.v1.u2.c1', JSON.stringify({ local: { cases: [kase('U2')] }, base: null }));
    window.localStorage.setItem('lb.cloud.unsent.v1.u2.c1.x', '{}');
    window.localStorage.setItem(QUEUE, JSON.stringify([{ op: 'upload', chamberId: 'c1', docId: 'd2', userId: 'u2', blobKey: 'file_u2' }]));
    idb.files.set('file_u2', pdf());
    await open('c1', 'u1');
    srv.uploads = 'drop';
    const waiting = await save('Waiting.pdf');
    srv.offline = true;
    updateDb((db) => void db.cases.push(kase('UNSENT')));
    await leave();
    await forgetAccount('u1', false);
    const left = Object.keys(window.localStorage);
    expect(left.filter((k) => k.includes('u1'))).toEqual([]);
    expect(left).toEqual(expect.arrayContaining(['lb.priv.v1.u2.c1', 'lb.cloud.unsent.v1.u2.c1.x', 'lb.db.v1']));
    expect(getDb().cases.map((c) => c.id)).toEqual(['OWN']);
    expect(await here(own)).toBe(true);
    expect(await here(waiting)).toBe(false);
    expect(idb.files.has('file_u2')).toBe(true);

    await forgetAccount('u1', true); // they chose to remove the device's practice too
    expect(getMode()).toBe('new');
    expect(await here(own)).toBe(false);
    expect(idb.files.has('file_u2')).toBe(true);
    expect(Object.keys(window.localStorage)).toContain('lb.priv.v1.u2.c1');
  });
});
