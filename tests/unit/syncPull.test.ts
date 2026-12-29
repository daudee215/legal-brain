/** Loading the chamber again while someone is working in it: slow answers, unchanged halves, and what the operator is told. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => [] as string[]);
vi.mock('../../src/lib/errorReport', () => ({ reportError: async (e: { message?: string }) => void reported.push(String(e?.message ?? e)) }));

import { samplePractice as seed } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import type { Case } from '../../src/types';
import { device, installDevices, removeDevices, server, type Device } from './devices';

const wait = (ms = 3000) => vi.advanceTimersByTimeAsync(ms);
const kase = (id: string): Case => ({ ...structuredClone(seed.cases[0]), id, title: `Case ${id}`, nextHearing: '2026-12-26' });
const chamber = () => {
  const { data, billing } = splitDb({ ...structuredClone(seed), cases: [kase('A')], books: [] });
  return server(data, billing);
};
const date = (srv: ReturnType<typeof server>) => (srv.rows.data.data.cases as Case[])[0].nextHearing;
const move = (d: Device, day: string) => d.run(() => d.store.updateDb((db) => void (db.cases[0].nextHearing = day)));
const status = (d: Device) => d.run(() => d.sync.getSyncStatus());

const open: Device[] = [];
const phone = async (srv: ReturnType<typeof server>, storage?: Storage) => {
  const d = await device(storage);
  open.push(d);
  await d.open(srv);
  await wait(10_000);
  return d;
};
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-20T08:00:00Z') });
  reported.length = 0;
  installDevices();
});
afterEach(() => {
  open.splice(0).forEach((d) => d.run(() => d.sync.stopSync()));
  removeDevices();
  vi.useRealTimers();
});

describe('an answer that comes after something newer was saved', () => {
  it.each([true, false])('does not put the old date back when returning to the app (server tells versions: %s)', async (tells) => {
    const srv = chamber();
    srv.tellsVersions = tells;
    const d = await phone(srv);
    srv.slowChamber = 4000;
    await d.focus();
    await wait(300);
    move(d, '2027-01-20');
    await wait(1000);
    expect(date(srv)).toBe('2027-01-20');
    for (let i = 0; i < 6; i++) {
      await wait(2000);
      expect(d.db().cases[0].nextHearing).toBe('2027-01-20');
    }
    expect(status(d).status).toBe('saved');
  });

  it('nor while the app is opening from its saved copy on a slow line', async () => {
    const srv = chamber();
    const first = await phone(srv);
    first.close();
    srv.slowChamber = 2500;
    const d = await device(first.storage);
    open.push(d);
    void d.open(srv);
    await wait(300);
    move(d, '2027-02-02');
    for (let i = 0; i < 10; i++) {
      await wait(1000);
      expect(d.db().cases[0].nextHearing).toBe('2027-02-02');
    }
    expect(date(srv)).toBe('2027-02-02');
    expect(status(d).status).toBe('saved');
  });

  it('a member added while a load was under way is there after asking again', async () => {
    const srv = chamber();
    const d = await phone(srv);
    srv.slowChamber = 1000;
    await d.focus();
    srv.members.m9 = 'junior';
    const done = d.run(() => d.sync.refreshSync());
    await wait(5000);
    await done;
    expect(d.db().chamber.members.some((m) => m.id === 'm9')).toBe(true);
  });
});

describe('returning to the app when nothing changed', () => {
  it('downloads nothing and leaves the screen alone, but still sees a changed role or a colleague’s save', async () => {
    const srv = chamber();
    const d = await phone(srv);
    const [loads, before] = [srv.loads, d.db()];
    await d.focus();
    await wait();
    expect(srv.loads).toBe(loads);
    expect(d.db()).toBe(before);

    srv.rows.data = { data: { ...srv.rows.data.data, cases: [{ ...kase('A'), nextHearing: '2027-03-03' }] }, version: srv.rows.data.version + 1 };
    await d.focus();
    await wait();
    expect(srv.loads).toBe(loads + 1); // the billing half did not change
    expect(d.db().cases[0].nextHearing).toBe('2027-03-03');
    expect(d.db().fees.length).toBeGreaterThan(0);

    srv.members.m1 = 'junior';
    await d.focus();
    await wait();
    expect(d.db().me.role).toBe('junior');
    expect(d.db().fees).toEqual([]);
    srv.members.m1 = 'senior';
    await d.focus();
    await wait();
    expect(d.db().fees.length).toBeGreaterThan(0);
  });
});

describe('the operator is told', () => {
  it('when the server refuses saves, but not when someone is only offline', async () => {
    const srv = chamber();
    const d = await phone(srv);
    d.net.offline = true;
    move(d, '2027-01-20');
    await wait();
    expect(reported).toEqual([]);
    d.net.offline = false;
    srv.hold = Promise.reject(Object.assign(new Error('column "x" does not exist'), { code: '42703' }));
    srv.hold.catch(() => {});
    await d.focus('online');
    await wait(500);
    await vi.dynamicImportSettled();
    expect(status(d).status).toBe('error');
    expect(reported).toEqual(['column "x" does not exist']);
    // Nor when the login ran out or the person was removed from the chamber.
    for (const m of ['JWT expired', 'not a member of this chamber']) {
      srv.hold = Promise.reject(new Error(m));
      srv.hold.catch(() => {});
      await wait(70_000);
    }
    await vi.dynamicImportSettled();
    expect(reported.filter((m) => !m.startsWith('column'))).toEqual([]);
  });
});
