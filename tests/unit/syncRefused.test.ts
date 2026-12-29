/** Work not sent yet when the person's place in the chamber changed meanwhile, against a server that keeps its own rules. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePractice as seed } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import type { Backend } from '../../src/lib/cloud/sync';
import type { FeeLedger } from '../../src/types';
import { device, installDevices, memoryStorage, removeDevices, server, type Device } from './devices';

const wait = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);
const open: Device[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-20T08:00:00Z') });
  installDevices();
});
afterEach(() => {
  open.splice(0).forEach((d) => d.run(() => d.sync.stopSync()));
  removeDevices();
  vi.useRealTimers();
});

/** Refuses what supabase/schema.sql refuses, and answers "nothing" to someone who is not a member. */
function chamber() {
  const { data, billing } = splitDb({ ...structuredClone(seed), books: [], fees: [], expenses: [] });
  const srv = server(data, billing);
  const count = { saves: 0, noBilling: false };
  const real = srv.be;
  srv.be = (net, user) => {
    const be = real(net, user);
    const mine = <T,>(x: T, none: T) => (srv.members[user] ? x : none);
    return {
      ...be,
      loadChamber: async (c) => mine(await be.loadChamber(c), null),
      loadMembers: async (c) => mine(await be.loadMembers(c), []),
      loadDoc: async (c, k) => mine(k === 'billing' && count.noBilling ? null : await be.loadDoc(c, k), null),
      saveDoc: async (c, k, d, v) => {
        if (net.offline) throw new TypeError('Failed to fetch');
        count.saves++;
        if (!srv.members[user]) throw { message: 'not a member of this chamber', code: 'P0001' };
        if (k === 'billing' && srv.members[user] !== 'senior') throw { message: 'only a senior can change fees', code: 'P0001' };
        return be.saveDoc(c, k, d, v);
      },
    } satisfies Backend;
  };
  return { srv, count };
}
async function on(srv: ReturnType<typeof server>, storage: Storage, user = 'm1') {
  const d = await device(storage);
  open.push(d);
  await d.open(srv, user);
  await wait();
  return d;
}
const pay = (d: Device) => d.run(() => d.store.updateDb((db) => void db.fees.push({ caseId: 'k1', agreed: 9000, payments: [{ date: '2026-12-20', amount: 7777, mode: 'Cash' }] })));
const paid = (srv: ReturnType<typeof server>) => (srv.rows.billing.data.fees as FeeLedger[]).flatMap((f) => f.payments.map((p) => p.amount));

describe('a senior made a junior while a payment was not sent yet', () => {
  it.each(['still open', 'closed meanwhile'])('is told that the fees were not saved, and goes on working (%s)', async (how) => {
    const { srv, count } = chamber();
    const storage = memoryStorage();
    let d = await on(srv, storage);
    d.net.offline = true;
    pay(d);
    await wait();
    srv.members.m1 = 'junior';
    if (how === 'still open') {
      d.net.offline = false;
      await d.focus('online');
    } else {
      d.close();
      d = await on(srv, storage);
    }
    await wait(20_000);
    expect(d.db().me.role).toBe('junior');
    expect(d.run(() => d.sync.getSyncStatus())).toMatchObject({ status: 'saved', undone: ['fees'] });
    expect(count.saves).toBeLessThan(3);
    d.run(() => d.edit.addTask({ title: 'Later work', assigneeId: 'm1' }));
    await wait();
    expect((srv.rows.data.data.tasks as { title: string }[]).some((t) => t.title === 'Later work')).toBe(true);
  });
});

it('someone removed while an outcome was not sent is told so, not shown a refused save for ever; the outcome stays on the device', async () => {
  const { srv } = chamber();
  const storage = memoryStorage();
  const d = await on(srv, storage, 'm2');
  d.net.offline = true;
  d.run(() => d.edit.recordOutcome('k1', { date: '2026-12-20', proceedings: 'Adjourned', nextDate: '2027-01-15', authorId: 'm2' }));
  await wait();
  delete srv.members.m2;
  d.net.offline = false;
  await d.focus('online');
  await wait(20_000);
  expect(d.run(() => d.sync.getSyncStatus()).removed).toBe(true);
  expect(d.run(() => d.sync.keptUnsent('m2'))).toHaveLength(1);
});

it('a refused save is tried again less and less often', async () => {
  const { srv, count } = chamber();
  const d = await on(srv, memoryStorage());
  srv.hold = Promise.reject({ message: 'something in the data is not allowed', code: 'P0001' });
  srv.hold.catch(() => {});
  d.run(() => d.edit.addTask({ title: 'Refused', assigneeId: 'm1' }));
  await wait(10 * 60_000);
  expect(d.run(() => d.sync.getSyncStatus()).status).toBe('error');
  expect(count.saves).toBeGreaterThan(3);
  expect(count.saves).toBeLessThan(20);
});

it('an empty answer for the fees (the login ran out in between) does not erase a payment not sent yet', async () => {
  const { srv, count } = chamber();
  const storage = memoryStorage();
  const first = await on(srv, storage);
  first.net.offline = true;
  pay(first);
  await wait();
  first.close();
  count.noBilling = true;
  const d = await on(srv, storage);
  expect(d.db().fees.flatMap((f) => f.payments.map((p) => p.amount))).toEqual([7777]);
  count.noBilling = false;
  await wait(60_000);
  expect(paid(srv)).toEqual([7777]);
  expect(d.run(() => d.sync.getSyncStatus()).status).toBe('saved');
});
