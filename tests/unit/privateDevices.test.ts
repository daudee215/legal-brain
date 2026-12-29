/** One person's private items on two devices, in two tabs, and on a device with no room left. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePractice as seed } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import type { Case, Task } from '../../src/types';
import { device, installDevices, installLocks, memoryStorage, removeDevices, server, type Device } from './devices';

const wait = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);
const chamber = () => {
  const { data, billing } = splitDb({ ...structuredClone(seed), books: [], diary: [], tasks: [] });
  return server(data, billing);
};
const add = (d: Device, title: string) => d.run(() => d.edit.addTask({ title, assigneeId: 'm1', private: true } as Omit<Task, 'id' | 'createdAt' | 'done'>));
const titles = (d: Device) => d.db().tasks.map((t) => t.title).sort();
const kept = (srv: ReturnType<typeof server>) => (srv.own.get('m1.c1')?.data.tasks ?? []).map((t) => t.title).sort();

const open: Device[] = [];
async function on(srv: ReturnType<typeof server>, storage?: Storage) {
  const d = await device(storage);
  open.push(d);
  await d.open(srv);
  await wait();
  return d;
}
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-20T08:00:00Z') });
  installDevices();
});
afterEach(() => {
  open.splice(0).forEach((d) => d.run(() => d.sync.stopSync()));
  removeDevices();
  vi.useRealTimers();
});

describe('two devices of one person', () => {
  it.each([0, 60, 120, 400])('both saving at the same moment (%i ms apart) keep both items', async (gap) => {
    const srv = chamber();
    srv.slowPrivate = 150;
    const [laptop, phone] = [await on(srv), await on(srv)];
    laptop.net.offline = phone.net.offline = true;
    add(laptop, 'laptop task');
    add(phone, 'phone task');
    await wait();
    laptop.net.offline = phone.net.offline = false;
    void laptop.focus('online');
    await wait(gap);
    void phone.focus('online');
    await wait(10_000);
    expect(kept(srv)).toEqual(['laptop task', 'phone task']);
    await laptop.focus();
    await phone.focus();
    await wait();
    expect(titles(laptop)).toEqual(['laptop task', 'phone task']);
    expect(titles(phone)).toEqual(['laptop task', 'phone task']);
    expect(laptop.run(() => laptop.priv.privateStatus())).toBe('synced');
  });
});

describe('two tabs of one browser', () => {
  it('private items written offline in each are both there after closing', async () => {
    const [srv, storage] = [chamber(), memoryStorage()];
    const [a, b] = [await on(srv, storage), await on(srv, storage)];
    a.net.offline = b.net.offline = true;
    add(a, 'first tab');
    await wait();
    add(b, 'second tab');
    await wait();
    a.close();
    b.close();
    const again = await on(srv, storage);
    expect(titles(again)).toEqual(['first tab', 'second tab']);
    expect(kept(srv)).toEqual(['first tab', 'second tab']);
  });
});

describe('a private case changed in two places', () => {
  const hearings = (cs: unknown) => ((cs ?? []) as Case[]).flatMap((c) => c.hearings.map((h) => h.proceedings));
  const quiet = (d: Device) => d.run(() => d.edit.addCase({ title: 'Quiet', caseNo: '', category: 'Civil', courtId: 'lhc', private: true, nextHearing: '2027-01-05' })).id;
  const outcome = (d: Device, id: string, proceedings: string) => d.run(() => d.edit.recordOutcome(id, { date: '2026-12-20', proceedings, nextDate: '2027-01-15', authorId: 'm1' }));

  it('a date changed offline, and changed again after opening the app anew, is the newer one', async () => {
    const [srv, storage] = [chamber(), memoryStorage()];
    const a = await on(srv, storage);
    const id = quiet(a);
    await wait();
    a.net.offline = true;
    a.run(() => a.edit.updateCase(id, { nextHearing: '2027-01-12' }));
    a.close();
    const b = await device(storage);
    open.push(b);
    b.net.offline = true;
    await b.open(srv);
    await wait();
    b.run(() => b.edit.updateCase(id, { nextHearing: '2027-02-20' }));
    expect(b.db().cases.find((c) => c.id === id)!.nextHearing).toContain('2027-02-20');
    b.net.offline = false;
    await b.focus('online');
    await wait();
    expect(srv.own.get('m1.c1')!.data.cases[0].nextHearing).toContain('2027-02-20');
  });

  it('shared in a tab that had not seen the outcome recorded in the other tab: the outcome goes along', async () => {
    installLocks();
    const [srv, storage] = [chamber(), memoryStorage()];
    const a = await on(srv, storage);
    const id = quiet(a);
    await wait();
    const b = await on(srv, storage);
    b.net.offline = true;
    outcome(a, id, 'Recorded in the first tab');
    await wait();
    b.run(() => b.edit.updateCase(id, { private: false }));
    b.net.offline = false;
    await b.focus('online');
    await wait();
    await a.focus();
    await wait();
    expect(srv.where(id)).toEqual({ chamber: true, priv: false });
    expect(hearings(srv.rows.data.data.cases)).toContain('Recorded in the first tab');
  });

  it.each([0, 1000])('shared on a device that had not seen the outcome recorded on another: the outcome goes along (private store %i ms later)', async (slow) => {
    const srv = chamber();
    const [phone, laptop] = [await on(srv), await on(srv)];
    const id = quiet(phone);
    await wait();
    await laptop.focus();
    await wait();
    laptop.net.offline = true;
    outcome(phone, id, 'Recorded on the phone');
    await wait();
    laptop.run(() => laptop.edit.updateCase(id, { private: false }));
    await wait();
    srv.slowPrivate = slow;
    laptop.net.offline = false;
    await laptop.focus('online');
    await wait(10_000);
    await phone.focus();
    await wait(10_000);
    expect(srv.where(id)).toEqual({ chamber: true, priv: false });
    expect(hearings(srv.rows.data.data.cases)).toContain('Recorded on the phone');
    expect(hearings(phone.db().cases)).toContain('Recorded on the phone');
  });

  it.each(['another device', 'another tab'])('shared from %s that had not seen the new date: the new date holds', async (where) => {
    installLocks();
    const [srv, storage] = [chamber(), memoryStorage()];
    const a = await on(srv, storage);
    const id = quiet(a);
    await wait();
    const b = await on(srv, where === 'another tab' ? storage : undefined);
    b.net.offline = true;
    a.run(() => a.edit.updateCase(id, { nextHearing: '2027-03-01', stage: 'Evidence' }));
    await wait();
    a.close();
    b.run(() => b.edit.updateCase(id, { private: false }));
    await wait();
    b.net.offline = false;
    await b.focus('online');
    await wait(10_000);
    expect(srv.where(id)).toEqual({ chamber: true, priv: false });
    const c = (srv.rows.data.data.cases as Case[]).find((x) => x.id === id)!;
    expect(c.nextHearing).toContain('2027-03-01');
    expect(c.stage).toBe('Evidence');
  });

  it('a colleague’s late hearing that reaches two devices at once is entered once', async () => {
    const srv = chamber();
    const [phone, laptop, colleague] = [await on(srv), await on(srv), await device()];
    open.push(colleague);
    await colleague.open(srv, 'm2');
    await wait();
    colleague.net.offline = true;
    outcome(colleague, 'k2', 'From the colleague');
    await wait();
    phone.run(() => phone.edit.updateCase('k2', { private: true }));
    await wait();
    await laptop.focus();
    await wait();
    laptop.net.offline = true;
    outcome(laptop, 'k2', 'From the laptop');
    await wait();
    laptop.net.offline = colleague.net.offline = false;
    void laptop.focus('online');
    void colleague.focus('online');
    await wait(10_000);
    for (const d of [phone, laptop, phone, laptop]) {
      await d.focus();
      await wait();
    }
    const mine = srv.own.get('m1.c1')!.data.cases.filter((c) => c.id === 'k2');
    expect(hearings(mine).filter((h) => h.startsWith('From')).sort()).toEqual(['From the colleague', 'From the laptop']);
  });
});

describe('a private item and the browser closing', () => {
  it('is sent at once when the app goes out of sight', async () => {
    const srv = chamber();
    const d = await on(srv);
    add(d, 'just typed');
    await d.focus('pagehide');
    expect(kept(srv)).toEqual(['just typed']);
  });

  it('is said to be at risk when the device has no room for it', async () => {
    const srv = chamber();
    const d = await on(srv, memoryStorage(200));
    expect(d.run(() => d.priv.privateAtRisk())).toBe(false);
    d.net.offline = true;
    add(d, 'nowhere to keep this');
    await wait();
    expect(d.run(() => d.priv.privateAtRisk())).toBe(true);
    d.net.offline = false;
    await d.focus('online');
    await wait();
    expect(kept(srv)).toEqual(['nowhere to keep this']);
    expect(d.run(() => d.priv.privateAtRisk())).toBe(false);
  });
});
