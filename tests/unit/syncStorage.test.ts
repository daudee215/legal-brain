/** What this browser keeps of a chamber: with several tabs open, with a large practice, and when its storage is full. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const idb = vi.hoisted(() => ({ works: true, rows: new Map<string, unknown>() }));
vi.mock('idb-keyval', () => {
  const ok = () => {
    if (!idb.works) throw new Error('no IndexedDB');
  };
  return {
    createStore: () => ({}),
    get: async (k: string) => (ok(), idb.rows.get(k)),
    set: async (k: string, v: unknown) => (ok(), void idb.rows.set(k, v)),
    del: async (k: string) => (ok(), void idb.rows.delete(k)),
    delMany: async (ks: string[]) => (ok(), ks.forEach((k) => idb.rows.delete(k))),
    keys: async () => (ok(), [...idb.rows.keys()]),
    clear: async () => (ok(), idb.rows.clear()),
  };
});

import { samplePractice as seed } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import type { Case, DiaryEntry } from '../../src/types';
import { device, installDevices, installLocks, memoryStorage, removeDevices, server, type Device } from './devices';

const FULL = 5 * 1024 * 1024; // characters a browser gives one site
const kase = (id: string, hearings = 1): Case => ({
  ...structuredClone(seed.cases[0]),
  id,
  title: `Case ${id}`,
  nextHearing: '2027-01-10',
  hearings: Array.from({ length: hearings }, (_, i) => ({ date: `2026-${String((i % 12) + 1).padStart(2, '0')}-04`, proceedings: `Hearing ${i}: adjourned at the request of counsel` })),
});
const chamber = (cases: Case[]) => {
  const { data, billing } = splitDb({ ...structuredClone(seed), cases, books: [] });
  return server(data, billing);
};
const onServer = (srv: ReturnType<typeof server>, id: string) => (srv.rows.data.data.cases as Case[]).find((c) => c.id === id);
const wait = (ms = 3000) => vi.advanceTimersByTimeAsync(ms);

const open: Device[] = [];
async function tab(storage: Storage, srv: ReturnType<typeof server>, o: { offline?: boolean } = {}) {
  const d = await device(storage);
  open.push(d);
  d.net.offline = !!o.offline;
  await d.open(srv);
  await wait();
  return d;
}
const move = (d: Device, id: string, day: string) => d.run(() => d.store.updateDb((db) => void (db.cases.find((c) => c.id === id)!.nextHearing = day)));
const note = (d: Device, text: string) => d.run(() => d.edit.addDiary({ text, authorId: 'm1' }));
/** A colleague saves on the server; nobody here hears of it until they look. */
const colleague = (srv: ReturnType<typeof server>, fn: (cases: Case[]) => void) => {
  const data = structuredClone(srv.rows.data.data);
  fn(data.cases as Case[]);
  srv.rows.data = { data, version: srv.rows.data.version + 1 };
};

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-20T08:00:00Z') });
  idb.works = true;
  idb.rows.clear();
  installDevices();
});
afterEach(() => {
  open.splice(0).forEach((d) => d.run(() => d.sync.stopSync()));
  removeDevices();
  vi.useRealTimers();
});

describe('two tabs of the same browser', () => {
  it('a sleeping tab that adds a note offline does not take back what the other tab saved', async () => {
    const [storage, srv] = [memoryStorage(), chamber([kase('OLD')])];
    const [a, b] = [await tab(storage, srv), await tab(storage, srv)];
    b.net.offline = true;
    move(a, 'OLD', '2027-01-20');
    a.run(() => a.store.updateDb((db) => void db.cases.push(kase('NEW'))));
    await wait();
    note(b, 'Note from the sleeping tab');
    await wait();
    a.close();
    b.close();
    const again = await tab(storage, srv);
    expect(onServer(srv, 'OLD')!.nextHearing).toBe('2027-01-20');
    expect(onServer(srv, 'NEW')).toBeTruthy();
    expect((srv.rows.data.data.diary as DiaryEntry[]).some((x) => x.text === 'Note from the sleeping tab')).toBe(true);
    expect(again.run(() => again.sync.getSyncStatus().status)).toBe('saved');
  });

  it('edits made offline in both are both kept when the browser is closed', async () => {
    const [storage, srv] = [memoryStorage(), chamber([kase('ONE'), kase('TWO')])];
    const [a, b] = [await tab(storage, srv), await tab(storage, srv)];
    a.net.offline = b.net.offline = true;
    move(a, 'ONE', '2027-02-01');
    await wait();
    move(b, 'TWO', '2027-02-02');
    await wait();
    a.close();
    b.close();
    // Opened again without signal, the person sees both; with signal, both are sent.
    const off = await tab(storage, srv, { offline: true });
    expect(off.db().cases.map((c) => c.nextHearing)).toEqual(['2027-02-01', '2027-02-02']);
    expect(off.run(() => off.sync.hasUnsyncedChanges())).toBe(true);
    off.close();
    await tab(storage, srv);
    expect([onServer(srv, 'ONE')!.nextHearing, onServer(srv, 'TWO')!.nextHearing]).toEqual(['2027-02-01', '2027-02-02']);
    expect(Object.keys(storage).filter((k) => k.startsWith('lb.cloud.unsent.'))).toEqual([]);
  });

  it('an edit in a tab closed at once is sent by the other tab', async () => {
    installLocks();
    const [storage, srv] = [memoryStorage(), chamber([kase('OLD')])];
    const [a, b] = [await tab(storage, srv), await tab(storage, srv)];
    move(a, 'OLD', '2027-01-20');
    a.close();
    await b.focus();
    await wait();
    expect(onServer(srv, 'OLD')!.nextHearing).toBe('2027-01-20');
    expect(b.db().cases[0].nextHearing).toBe('2027-01-20');
  });

  it('does not take over the unsent work of a tab that is still open', async () => {
    installLocks();
    const [storage, srv] = [memoryStorage(), chamber([kase('OLD')])];
    const [a, b] = [await tab(storage, srv), await tab(storage, srv)];
    a.net.offline = true;
    move(a, 'OLD', '2027-01-20');
    await wait();
    await b.focus();
    await wait();
    expect(onServer(srv, 'OLD')!.nextHearing).toBe('2027-01-10');
    move(a, 'OLD', '2027-01-21'); // corrected before it was ever sent
    a.net.offline = false;
    await a.focus('online');
    await wait();
    expect(onServer(srv, 'OLD')!.nextHearing).toBe('2027-01-21');
  });

  it('going to the background sends an edit at once', async () => {
    const [storage, srv] = [memoryStorage(), chamber([kase('OLD')])];
    const a = await tab(storage, srv);
    move(a, 'OLD', '2027-01-20');
    await a.focus('pagehide');
    expect(onServer(srv, 'OLD')!.nextHearing).toBe('2027-01-20');
  });
});

describe('a large practice', () => {
  const large = (n: number, hearings = 6) => chamber(Array.from({ length: n }, (_, i) => kase(`k${i}`, hearings)));

  it.each([2000, 5000])('%i cases: an edit made offline is there after closing the app, and is sent', async (n) => {
    const [storage, srv] = [memoryStorage(FULL), large(n)];
    const a = await tab(storage, srv);
    a.net.offline = true;
    move(a, 'k7', '2027-02-20');
    await wait();
    expect(a.run(() => a.sync.getSyncStatus())).toMatchObject({ status: 'offline', atRisk: false });
    a.close();
    const off = await tab(storage, srv, { offline: true });
    expect(off.db().cases).toHaveLength(n);
    expect(off.db().cases[7].nextHearing).toBe('2027-02-20');
    off.close();
    await tab(storage, srv);
    expect(onServer(srv, 'k7')!.nextHearing).toBe('2027-02-20');
    expect(srv.rows.data.data.cases).toHaveLength(n);
  }, 60_000);

  it('signing out removes a copy that was too big for the ordinary storage', async () => {
    const [storage, srv] = [memoryStorage(FULL), large(5000)];
    const a = await tab(storage, srv);
    expect([...idb.rows.values()].join('')).toContain('Case k7');
    a.run(() => a.sync.stopSync());
    await wait();
    expect([...idb.rows.values()].join('')).not.toContain('Case k7');
    expect(Object.keys(storage)).toEqual([]);
  }, 60_000);
});

describe('storage nearly full', () => {
  it('never takes back a colleague’s work, whichever write fails', async () => {
    const srv0 = chamber([kase('A', 3), kase('B', 3)]);
    const probe = memoryStorage();
    (await tab(probe, srv0)).close();
    const used = Object.entries({ ...probe }).reduce((x, [k, v]) => x + k.length + v.length, 0);
    for (const works of [true, false]) {
      for (let room = 0; room <= 2400; room += 200) {
        idb.works = works;
        idb.rows.clear();
        const [storage, srv] = [memoryStorage(used + room), chamber([kase('A', 3), kase('B', 3)])];
        const a = await tab(storage, srv);
        colleague(srv, (cases) => {
          cases.push(kase('NEW'));
          cases[1].nextHearing = '2027-02-02';
          cases[1].hearings.push({ date: '2026-12-19', proceedings: 'Recorded by a colleague' });
        });
        await a.focus();
        await wait();
        a.close();
        const again = await tab(storage, srv);
        await wait();
        expect(srv.rows.data.data.cases, `room ${room}`).toHaveLength(3);
        expect(onServer(srv, 'B'), `room ${room}`).toMatchObject({ nextHearing: '2027-02-02', hearings: [{}, {}, {}, {}] });
        again.close();
      }
    }
  }, 60_000);

  it('makes room for unsent work, and says so when even that cannot be kept', async () => {
    idb.works = false;
    const srv = chamber([kase('A', 3)]);
    const probe = memoryStorage();
    (await tab(probe, srv)).close();
    const used = Object.entries({ ...probe }).reduce((x, [k, v]) => x + k.length + v.length, 0);
    const storage = memoryStorage(used + 100);
    const a = await tab(storage, srv);
    a.net.offline = true;
    move(a, 'A', '2027-02-20'); // about 3,000 characters with the copy it is compared with: fits only without the saved copy
    await wait();
    expect(a.run(() => a.sync.getSyncStatus())).toMatchObject({ status: 'offline', atRisk: false });
    a.close();
    await tab(storage, srv);
    expect(onServer(srv, 'A')!.nextHearing).toBe('2027-02-20');

    const tiny = memoryStorage(300);
    const b = await tab(tiny, srv);
    b.net.offline = true;
    move(b, 'A', '2027-03-20');
    await wait();
    const st = b.run(() => b.sync.getSyncStatus());
    expect(st).toMatchObject({ status: 'offline', atRisk: true });
    expect(st.error).not.toContain('kept on this device');
    const leave = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);
    b.net.offline = false;
    await b.focus('online');
    await wait();
    expect(onServer(srv, 'A')!.nextHearing).toBe('2027-03-20');
    expect(b.run(() => b.sync.getSyncStatus().atRisk)).toBe(false);
  });
});

describe('a copy kept by the version before this one', () => {
  it('opens, and what was not sent yet is sent; a copy older than its comparison copy deletes nothing', async () => {
    const srv = chamber([kase('A'), kase('GONE')]);
    const storage = memoryStorage();
    const { data, billing } = structuredClone({ data: srv.rows.data.data, billing: srv.rows.billing.data });
    const me = { id: 'm1', name: 'm1', email: '', role: 'senior' };
    const db = { ...structuredClone(seed), ...data, ...billing, chamber: { id: 'c1', name: 'Khan & Associates', members: [me] }, me, cases: [{ ...kase('A'), nextHearing: '2027-02-20' }, kase('OFFLINE')] };
    storage.setItem('lb.cloud.cache.v1', JSON.stringify(db));
    storage.setItem('lb.cloud.meta.v1', JSON.stringify({ chamberId: 'c1', base: { data, billing }, versions: { data: 1, billing: 1 } }));
    const off = await tab(storage, srv, { offline: true });
    expect(off.db().cases.map((c) => c.id).sort()).toEqual(['A', 'GONE', 'OFFLINE']);
    off.net.offline = false;
    await off.focus('online');
    await wait();
    expect((srv.rows.data.data.cases as Case[]).map((c) => c.id).sort()).toEqual(['A', 'GONE', 'OFFLINE']);
    expect(onServer(srv, 'A')!.nextHearing).toBe('2027-02-20');
    expect(storage.getItem('lb.cloud.meta.v1')).toBeNull();
  });

  it('a case and a note made private without signal leave the chamber; the date a colleague gave the case meanwhile is kept', async () => {
    const srv = chamber([kase('A'), kase('MINE')]);
    srv.rows.data.data.diary = [{ id: 'loose', date: '2026-12-01', text: 'Loose note', authorId: 'm1' }] as DiaryEntry[] as never;
    const storage = memoryStorage();
    const { data, billing } = structuredClone({ data: srv.rows.data.data, billing: srv.rows.billing.data });
    const me = { id: 'm1', name: 'm1', email: '', role: 'senior' };
    const [diary, cases] = [data.diary as DiaryEntry[], data.cases as Case[]];
    const db = { ...structuredClone(seed), ...data, ...billing, chamber: { id: 'c1', name: 'Khan & Associates', members: [me] }, me, cases: [kase('A')], diary: [] };
    storage.setItem('lb.cloud.cache.v1', JSON.stringify(db));
    storage.setItem('lb.cloud.meta.v1', JSON.stringify({ chamberId: 'c1', base: { data, billing }, versions: { data: 1, billing: 1 } }));
    const mine = { cases: cases.filter((c) => c.id === 'MINE').map((c) => ({ ...c, private: true })), diary: diary.map((e) => ({ ...e, private: true })) };
    storage.setItem('lb.priv.v1.m1.c1', JSON.stringify({ local: mine, base: null, seen: '', serverOk: true }));
    colleague(srv, (cs) => {
      const c = cs.find((x) => x.id === 'MINE')!;
      c.nextHearing = '2027-05-05';
      c.hearings.push({ date: '2026-12-18', proceedings: 'Adjourned', nextDate: '2027-05-05' });
    });

    const d = await tab(storage, srv);
    await wait(10_000);
    expect(onServer(srv, 'MINE')).toBeUndefined();
    expect((srv.rows.data.data.diary as DiaryEntry[]).some((e) => e.id === 'loose')).toBe(false);
    expect(onServer(srv, 'A')).toBeTruthy();
    expect(d.db().cases.find((c) => c.id === 'MINE')).toMatchObject({ private: true, nextHearing: '2027-05-05' });
    expect(d.db().diary.find((e) => e.id === 'loose')?.private).toBe(true);
  });

  it('what a tab of that version writes beside this one does not stay: a page it left would put old hearing dates back', async () => {
    const srv = chamber([kase('A')]);
    const storage = memoryStorage();
    const d = await tab(storage, srv);
    storage.setItem('lb.cloud.meta.v1', JSON.stringify({ chamberId: 'c1', base: { data: srv.rows.data.data, billing: srv.rows.billing.data }, versions: { data: 1, billing: 1 } }));
    colleague(srv, (cs) => void (cs[0].nextHearing = '2027-05-05'));
    await d.focus();
    await wait();
    expect(d.db().cases[0].nextHearing).toBe('2027-05-05');
    expect(storage.getItem('lb.cloud.cache.v1')).toContain('2027-05-05');
    expect(storage.getItem('lb.cloud.meta.v1')).toBeNull();
  });
});
