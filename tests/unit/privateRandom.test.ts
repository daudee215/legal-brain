/**
 * Many made-up afternoons: one person with two tabs and a second device, and a colleague, record hearings and payments
 * and move cases between private and shared, with the connection coming and going and the app being closed. Whatever the
 * order, every hearing and payment is there once at the end, and every case is in one place. Each number is a fixed order.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { samplePractice as seed } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import type { Case, FeeLedger } from '../../src/types';
import { device, installDevices, installLocks, memoryStorage, removeDevices, server, type Device } from './devices';

const wait = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);
const kase = (id: string): Case => ({ ...structuredClone(seed.cases[0]), id, title: `Case ${id}`, status: 'pending', work: [], assignedTo: ['m1'], nextHearing: '2026-12-20', hearings: [] });
const random = (n: number) => () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const open: Device[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-20T08:00:00Z') });
  installDevices();
  installLocks();
});
afterEach(() => {
  open.splice(0).forEach((d) => d.run(() => d.sync.stopSync()));
  removeDevices();
  vi.useRealTimers();
});

const RUNS = Number(process.env.RUNS ?? 60);
it.each(Array.from({ length: RUNS }, (_, i) => i + 1))('afternoon %i', { timeout: 30_000 }, async (n) => {
  const r = random(n * 104729);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const { data, billing } = splitDb({ ...structuredClone(seed), cases: ['A', 'B', 'C'].map(kase), clients: [], causeList: [], docs: [], deadlines: [], books: [], diary: [], tasks: [], fees: [], expenses: [] });
  const srv = server(data, billing, { m1: 'senior', m4: 'senior' });
  const users = ['m1', 'm1', 'm1', 'm4'];
  const stores = users.map(() => memoryStorage());
  stores[1] = stores[0]; // two tabs of one browser
  const devs: Device[] = [];
  const start = async (i: number, offline = false) => {
    const d = await device(stores[i]);
    open.push(d);
    d.net.offline = offline;
    void d.open(srv, users[i]);
    await wait(700);
    devs[i] = d;
  };
  for (let i = 0; i < 4; i++) await start(i);
  const heard: string[] = [];
  const paid: number[] = [];
  for (let step = 0; step < 36; step++) {
    const i = Math.floor(r() * 4);
    const d = devs[i];
    const id = pick(['A', 'B', 'C']);
    const x = r();
    srv.slowPrivate = pick([0, 0, 200]);
    srv.slowChamber = pick([0, 0, 200]);
    const c = d.db().cases.find((y) => y.id === id);
    if (x < 0.12) d.net.offline = !d.net.offline;
    else if (x < 0.2) {
      d.close();
      await start(i, r() < 0.4);
    } else if (x < 0.4 && c && users[i] === 'm1') d.run(() => d.edit.updateCase(id, { private: !c.private }));
    else if (x < 0.62 && c) {
      d.run(() => d.edit.recordOutcome(id, { date: '2026-12-20', proceedings: `outcome ${step}`, nextDate: '2027-01-15', authorId: users[i] }));
      heard.push(`outcome ${step}`);
    } else if (x < 0.75 && c) {
      d.run(() => d.edit.addPayment(id, { date: '2026-12-20', amount: 1000 + step, mode: 'Cash' }));
      paid.push(1000 + step);
    } else if (x < 0.88) await d.focus(pick(['focus', 'online', 'pagehide']));
    await wait(pick([10, 100, 760, 900, 3000]));
  }
  srv.slowPrivate = srv.slowChamber = 0;
  for (const d of devs) d.net.offline = false;
  for (let round = 0; round < 4; round++) {
    for (const d of devs) {
      await d.focus('online');
      await wait(4000);
      await d.focus();
      await wait(4000);
    }
  }
  const mine = srv.own.get('m1.c1')?.data;
  for (const id of ['A', 'B', 'C']) {
    const at = srv.where(id);
    expect(at.chamber, `case ${id} is in one place`).toBe(!at.priv);
    for (const d of devs.slice(0, 3)) expect(d.db().cases.filter((c) => c.id === id).map((c) => !!c.private), `case ${id}`).toEqual([at.priv]);
  }
  const all = [...(srv.rows.data.data.cases as Case[]), ...(mine?.cases ?? [])];
  expect(all.flatMap((c) => c.hearings.map((h) => h.proceedings)).sort()).toEqual(heard.sort());
  const fees = [...(srv.rows.billing.data.fees as FeeLedger[]), ...(mine?.fees ?? [])];
  expect(fees.flatMap((f) => f.payments.map((p) => p.amount)).sort()).toEqual(paid.sort());
});
