/**
 * TEST-ONLY: several devices (or tabs) running the real app modules in one test, against one pretend server.
 * Each device has its own copy of the modules, its own browser storage and its own focus. Call `installDevices` after
 * `vi.useFakeTimers()` in `beforeEach`, and `removeDevices` in `afterEach`.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { vi } from 'vitest';
import type { Half } from '../../src/lib/cloud/split';
import type { Backend, Kind, MemberRow } from '../../src/lib/cloud/sync';
import type { PrivateBackend, PrivateRow } from '../../src/lib/privateData';
import type { Role } from '../../src/types';

/** Browser storage in memory; with `limit`, writing past that many characters fails the way a full device does. */
export function memoryStorage(limit = Infinity): Storage {
  const data: Record<string, string> = {};
  const size = () => Object.entries(data).reduce((n, [k, v]) => n + k.length + v.length, 0);
  const api: Record<string, unknown> = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      if (size() - (data[k]?.length ?? 0) + v.length > limit) throw new DOMException('full', 'QuotaExceededError');
      data[k] = String(v);
    },
    removeItem: (k: string) => void delete data[k],
    clear: () => Object.keys(data).forEach((k) => delete data[k]),
    key: (i: number) => Object.keys(data)[i] ?? null,
  };
  return new Proxy(data, { get: (t, k) => (k === 'length' ? Object.keys(t).length : (api[String(k)] ?? t[String(k)])) }) as unknown as Storage;
}

interface Here {
  storage: Storage;
  /** Closed: nothing it had planned happens any more. */
  dead?: boolean;
}
const here = new AsyncLocalStorage<Here>();
let realStorage: PropertyDescriptor | undefined;
let undo: (() => void)[] = [];
/** While set, `focus`, `online` and other window events reach this device only. */
let only: Here | null = null;

export function installDevices() {
  realStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const real = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => here.getStore()?.storage ?? real });
  undo.push(() => {
    if (realStorage) Object.defineProperty(globalThis, 'localStorage', realStorage);
  });
  for (const name of ['setTimeout', 'setInterval'] as const) {
    const timer = globalThis[name] as (fn: () => void, ms?: number) => unknown;
    (globalThis as Record<string, unknown>)[name] = (fn: () => void, ms?: number) => {
      const me = here.getStore();
      return timer(AsyncLocalStorage.bind(() => void (me?.dead || fn())), ms);
    };
  }
  for (const target of [window, document] as unknown as { addEventListener: (t: string, f: (e: Event) => void) => void; removeEventListener: (t: string, f: (e: Event) => void) => void }[]) {
    const [add, remove] = [target.addEventListener, target.removeEventListener];
    const bound = new Map<unknown, (e: Event) => void>();
    target.addEventListener = (t, f) => {
      const me = here.getStore();
      if (!me) return add.call(target, t, f);
      const run = AsyncLocalStorage.bind((e: Event) => {
        if (!me.dead && (!only || only === me)) f(e);
      });
      bound.set(f, run);
      add.call(target, t, run);
    };
    target.removeEventListener = (t, f) => remove.call(target, t, bound.get(f) ?? f);
    undo.push(() => Object.assign(target, { addEventListener: add, removeEventListener: remove }));
  }
}
export function removeDevices() {
  undo.forEach((fn) => fn());
  undo = [];
}

/** The browser's own record of which tabs are open (Web Locks), which jsdom lacks. */
export function installLocks() {
  const held = new Map<string, Here | undefined>();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (name: string, fn: () => Promise<unknown>) => {
        held.set(name, here.getStore());
        await fn();
        held.delete(name);
      },
      query: async () => ({ held: [...held].filter(([, tab]) => !tab?.dead).map(([name]) => ({ name })) }),
    },
  });
  undo.push(() => delete (navigator as { locks?: unknown }).locks);
}

/** Open the app on another device. Pass `storage` for a second tab of the same browser, or the same browser opened again later. */
export async function device(storage: Storage = memoryStorage()) {
  const me: Here = { storage };
  const run = <T,>(fn: () => T): T => here.run(me, fn);
  vi.resetModules();
  const app = await run(async () => ({
    store: await import('../../src/lib/store'),
    sync: await import('../../src/lib/cloud/sync'),
    priv: await import('../../src/lib/privateData'),
    edit: await import('../../src/lib/mutations'),
  }));
  return {
    ...app,
    storage,
    run,
    db: () => run(() => app.store.getDb()),
    /** The tab is closed, or the phone ends the app: no goodbye, only the browser's storage is left. */
    close() {
      me.dead = true;
      this.net.dead = true;
    },
    /** The person looks at this device again. */
    async focus(type = 'focus') {
      only = me;
      window.dispatchEvent(new Event(type));
      only = null;
      await vi.advanceTimersByTimeAsync(0);
    },
    async open(srv: ReturnType<typeof server>, userId = 'm1', chamberId = 'c1') {
      app.priv.setPrivateBackend(srv.priv(this.net, userId));
      await run(() => app.sync.startSync(chamberId, { backend: srv.be(this.net, userId), userId }));
    },
    /** Set `offline` to cut this device's connection. */
    net: { offline: false, dead: false },
  };
}
export type Device = Awaited<ReturnType<typeof device>>;

/** jsonb gives every object back with its keys in its own order. */
export const jsonb = <T,>(x: T): T =>
  (Array.isArray(x) ? x.map(jsonb) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([p], [q]) => p.length - q.length || (p < q ? -1 : 1)).map(([k, v]) => [k, jsonb(v)])) : x) as T;

type Net = { offline: boolean; dead: boolean };
/** One chamber and its members' private rows, with versioned saves, live updates and small delays that tests can set. */
export function server(data: Half, billing: Half = {}, members: Record<string, Role> = { m1: 'senior', m2: 'junior', m3: 'clerk' }) {
  const rows: Record<Kind, { data: Half; version: number }> = { data: { data: jsonb(data), version: 1 }, billing: { data: jsonb(billing), version: 1 } };
  const own = new Map<string, PrivateRow>();
  const listeners = new Set<(k: Kind, v: number) => void>();
  const wait = (ms: number) => (ms ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());
  const s = {
    rows,
    own,
    members,
    live: true,
    /** The private store answers this much later than the chamber does. */
    slowPrivate: 0,
    slowChamber: 0,
    /** How often a half was downloaded. */
    loads: 0,
    /** The server can say which versions it has without sending the halves. */
    tellsVersions: true,
    /** Awaited by the next save, which then never answers if it does not resolve. */
    hold: null as Promise<void> | null,
    be: (net: Net, user: string): Backend => {
      const up = () => {
        if (net.offline) throw new TypeError('Failed to fetch');
      };
      return {
        userId: async () => user,
        loadChamber: async (id) => (up(), { id, name: 'Khan & Associates', plan: 'chamber' }),
        loadMembers: async () => (up(), Object.entries(members).map(([user_id, role]): MemberRow => ({ user_id, role, name: user_id, email: `${user_id}@example.com` }))),
        loadDoc: async (_c, kind) => {
          up();
          s.loads++;
          const row = kind === 'billing' && members[user] !== 'senior' ? null : structuredClone(rows[kind]);
          await wait(s.slowChamber);
          if (net.dead) await new Promise(() => {});
          return row;
        },
        ...(s.tellsVersions && {
          loadVersions: async () => {
            up();
            await wait(s.slowChamber);
            return { data: rows.data.version, billing: members[user] === 'senior' ? rows.billing.version : null };
          },
        }),
        saveDoc: async (_c, kind, next, expected) => {
          up();
          if (s.hold) await s.hold;
          if (net.dead) await new Promise(() => {});
          if (rows[kind].version !== expected) return -1;
          rows[kind] = { data: jsonb(structuredClone(next)), version: expected + 1 };
          if (s.live) for (const fn of listeners) void Promise.resolve().then(() => fn(kind, expected + 1));
          return expected + 1;
        },
        listen: (_c, fn) => {
          const mine = AsyncLocalStorage.bind((k: Kind, v: number) => void (net.offline || net.dead || fn(k, v)));
          listeners.add(mine);
          return () => listeners.delete(mine);
        },
      };
    },
    priv: (net: Net, user: string): PrivateBackend => {
      const up = () => {
        if (net.offline) throw new TypeError('Failed to fetch');
      };
      return {
        load: async (u, c) => {
          up();
          const row = structuredClone(own.get(`${u}.${c}`) ?? null);
          await wait(s.slowPrivate);
          return row;
        },
        save: async (u, c, row, seen) => {
          up();
          if (u !== user) throw new Error('row-level security');
          await wait(s.slowPrivate);
          if (net.dead) await new Promise(() => {});
          if ((own.get(`${u}.${c}`)?.savedAt ?? null) !== seen) return 'clash';
          own.set(`${u}.${c}`, jsonb(structuredClone(row)));
        },
      };
    },
    /** Which of the two places on the server hold a record with this id. */
    where: (id: string, user = 'm1') => ({
      chamber: Object.values({ ...rows.data.data, ...rows.billing.data }).some((l) => (l as { id?: string }[]).some((x) => x.id === id)),
      priv: Object.values(own.get(`${user}.c1`)?.data ?? {}).some((l) => (l as { id?: string }[]).some((x) => x.id === id)),
    }),
  };
  return s;
}
