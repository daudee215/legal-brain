/** Bookmarks, hidden cards and the schedule choice of one person on several devices. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const srv = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, down: false, slow: 0 }));
vi.mock('../../src/lib/cloud/client', () => {
  const answer = async <T,>(fn: () => T) => {
    if (srv.down) return { data: null, error: { message: 'Failed to fetch' } };
    const data = structuredClone(fn());
    if (srv.slow) await new Promise((r) => setTimeout(r, srv.slow));
    return { data, error: null };
  };
  return {
    cloudEnabled: true,
    storedLogin: () => ({ id: 'm1' }),
    isNetworkError: () => true,
    reportCaught: () => {},
    expected: (m: string) => new Error(m),
    friendlyError: (e: Error) => e.message,
    supabase: () => ({
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: () => answer(() => srv.row && { data: srv.row }) }) }),
        upsert: (r: { data: Record<string, unknown> }) => answer(() => void (srv.row = structuredClone(r.data))),
      }),
    }),
  };
});

import { samplePractice as seed } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import { device, installDevices, removeDevices, server, type Device } from './devices';

const wait = (ms = 3000) => vi.advanceTimersByTimeAsync(ms);
const open: Device[] = [];
async function on(storage?: Storage) {
  const d = await device(storage);
  open.push(d);
  const { data, billing } = splitDb({ ...structuredClone(seed), books: [] });
  await d.open(server(data, billing));
  const me = await d.run(() => import('../../src/lib/personal'));
  await Promise.all([d.run(() => me._personalForTest().load()), wait()]);
  return { ...d, tap: (id: string) => d.run(() => me.toggleBookmark(id)), hide: (id: string, h: boolean) => d.run(() => me.setHidden(id, h)), schedule: (v: 'mine' | 'chamber') => d.run(() => me.setSchedule(v)), me: () => me._personalForTest().get() };
}
const saved = () => srv.row?.bookmarks as string[];

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-20T08:00:00Z') });
  Object.assign(srv, { row: { bookmarks: ['sc-1'], hidden: ['fees'], schedule: 'chamber', updatedAt: '2026-12-01T00:00:00.000Z' }, down: false, slow: 0 });
  installDevices();
});
afterEach(() => {
  open.splice(0).forEach((d) => d.run(() => d.sync.stopSync()));
  removeDevices();
  vi.useRealTimers();
});

describe('bookmarks on several devices', () => {
  it('one more on a laptop left open keeps those made on the phone, and a removal stays a removal', async () => {
    const [laptop, phone] = [await on(), await on()];
    for (const id of ['lhc-2', 'shc-3', 'ihc-4']) phone.tap(id);
    phone.hide('fees', false);
    phone.schedule('mine');
    await wait();
    laptop.tap('phc-5');
    laptop.tap('sc-1');
    await wait();
    expect(saved()).toEqual(['phc-5', 'ihc-4', 'shc-3', 'lhc-2']);
    expect(laptop.me()).toMatchObject({ bookmarks: saved(), hidden: [], schedule: 'mine' });
    await phone.focus();
    await wait();
    expect(phone.me().bookmarks).toEqual(saved());
  });

  it('a tap on a new device before the list has come adds to it', async () => {
    srv.row!.bookmarks = ['a', 'b', 'c', 'd'];
    srv.down = true;
    const d = await on();
    d.tap('new');
    await wait();
    expect(saved()).toEqual(['a', 'b', 'c', 'd']);
    srv.down = false;
    await d.focus('online');
    await wait();
    expect(saved()).toEqual(['new', 'a', 'b', 'c', 'd']);
    expect(d.me().bookmarks).toEqual(saved());
  });

  it('a tap while the list is loading or being saved is not lost', async () => {
    srv.slow = 1500;
    const d = await on();
    d.tap('x');
    await wait(1000);
    d.tap('y');
    await wait(1000);
    d.tap('z');
    await wait(15_000);
    expect(saved()).toEqual(['z', 'y', 'x', 'sc-1']);
  });

  it('what was tapped offline is sent the next time the app opens', async () => {
    const d = await on();
    srv.down = true;
    d.tap('x');
    d.tap('sc-1');
    await wait();
    d.close();
    srv.down = false;
    await on(d.storage);
    expect(saved()).toEqual(['x']);
  });
});
