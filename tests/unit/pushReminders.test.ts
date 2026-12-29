// @vitest-environment node
/**
 * The function that sends hearing reminders (supabase/functions/push-reminders/index.ts), run whole with a stand-in
 * Deno, database and push service. The rules it follows are tested in pushPlan.test.ts.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { b64url } from '../../supabase/functions/_shared/webpush';

const TOKEN = 't'.repeat(43);
const HOST = 'https://db.example.co';
type Row = { endpoint: string; user_id: string; p256dh: string; auth: string; lang: string; evening_hour: number; morning_hour: number; sent: string[] };
type Call = { method: string; path: string; body: Record<string, unknown> | null; key: string };

let handler: (req: Request) => Promise<Response>;
let env: Record<string, string>;
/** Start the function afresh. It is not type-checked with the app: it is Deno's. */
const start = async () => {
  vi.resetModules();
  const entry = '../../supabase/functions/push-reminders/index.ts';
  await import(/* @vite-ignore */ entry);
};
let phoneKey = '';
let phones: Row[];
let shared: Record<string, unknown[]>;
let priv: Record<string, unknown[]>;
/** The push service's answer for an address: a status, or 'down' for no answer at all. */
let pushAnswer: (endpoint: string) => number | 'down';
/** A database answer that replaces the usual one, by path. */
let dbAnswer: (method: string, path: string) => number | 'down' | undefined;
let calls: Call[];
let pushed: { endpoint: string; ttl: number }[];
let atOnce = 0;
let mostAtOnce = 0;

const pkt = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+05:00`);
const inIds = (path: string, col: string) => [...(new RegExp(`${col}=in\\.\\(([^)]*)\\)`).exec(path)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]);

async function fakeFetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  const url = String(input);
  const method = init.method ?? 'GET';
  const headers = new Headers(init.headers);
  if (!url.startsWith(HOST)) {
    atOnce++;
    mostAtOnce = Math.max(mostAtOnce, atOnce);
    await new Promise((r) => setTimeout(r, 1));
    atOnce--;
    pushed.push({ endpoint: url, ttl: Number(headers.get('ttl')) });
    const a = pushAnswer(url);
    if (a === 'down') throw new TypeError('connection reset');
    return new Response(null, { status: a });
  }
  const path = decodeURIComponent(url.slice(`${HOST}/rest/v1/`.length));
  // What a gateway in front of the database does with a very long address.
  if (url.length > 16_000) return new Response('too long', { status: 414 });
  calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : null, key: headers.get('apikey') ?? '' });
  const special = dbAnswer(method, path);
  if (special === 'down') throw new TypeError('connection reset');
  if (special) return new Response('{"message":"refused"}', { status: special });
  const table = path.split('?')[0];
  const q = new URLSearchParams(path.split('?')[1]);
  // The database gives at most 1,000 rows, whatever is asked for.
  const page = <T,>(rows: T[]) => Response.json(rows.slice(Number(q.get('offset') ?? 0)).slice(0, Math.min(1000, Number(q.get('limit') ?? 1000))));
  if (table === 'push_subscriptions') {
    if (method === 'GET') return page([...phones].sort((a, b) => a.endpoint.localeCompare(b.endpoint)));
    const endpoint = path.slice(path.indexOf('endpoint=eq.') + 12);
    if (method === 'DELETE') phones = phones.filter((p) => p.endpoint !== endpoint);
    else phones = phones.map((p) => (p.endpoint === endpoint ? { ...p, ...JSON.parse(String(init.body)) } : p));
    return new Response(null, { status: 204 });
  }
  // Everyone has a chamber of their own, named after them.
  if (table === 'members') return page(inIds(path, 'user_id').map((u) => ({ user_id: u, chamber_id: `c-${u}` })));
  if (table === 'chamber_data') return page(inIds(path, 'chamber_id').map((c) => ({ chamber_id: c, cases: shared[c] ?? [] })));
  if (table === 'user_private_data') return page(inIds(path, 'user_id').filter((u) => priv[u]).map((u) => ({ user_id: u, chamber_id: `c-${u}`, cases: priv[u] })));
  if (table.startsWith('rpc/')) return new Response(null, { status: 204 });
  return new Response('{}', { status: 404 });
}

const phone = (user: string, over: Partial<Row> = {}): Row => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${user}`,
  user_id: user,
  p256dh: phoneKey,
  auth: b64url(new Uint8Array(16).fill(7)),
  lang: 'en',
  evening_hour: 20,
  morning_hour: 7,
  sent: [],
  ...over,
});
const hearing = (day: string, courtId = 'lhc') => ({ id: `k${Math.random()}`, courtId, nextHearing: day });
async function run(at: Date): Promise<{ status: number; body: Record<string, unknown> }> {
  vi.setSystemTime(at);
  const res = await handler(new Request('https://x/push-reminders', { method: 'POST', headers: { 'x-push-token': TOKEN } }));
  return { status: res.status, body: await res.json() };
}
const told = () => calls.filter((c) => c.path === 'rpc/report_error');
const sentOf = (user: string) => phones.find((p) => p.user_id === user)?.sent;

beforeAll(async () => {
  const subtle = globalThis.crypto.subtle;
  const pair = async (name: 'ECDH' | 'ECDSA') => {
    const k = (await subtle.generateKey({ name, namedCurve: 'P-256' }, true, name === 'ECDH' ? ['deriveBits'] : ['sign', 'verify'])) as CryptoKeyPair;
    return { pub: b64url(new Uint8Array(await subtle.exportKey('raw', k.publicKey))), d: (await subtle.exportKey('jwk', k.privateKey)).d! };
  };
  phoneKey = (await pair('ECDH')).pub;
  const vapid = await pair('ECDSA');
  env = {
    SUPABASE_URL: HOST,
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    SUPABASE_ANON_KEY: 'public-key',
    PUSH_CRON_TOKEN: TOKEN,
    VAPID_PUBLIC_KEY: vapid.pub,
    VAPID_PRIVATE_KEY: vapid.d,
  };
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: typeof handler) => (handler = h) });
  vi.stubGlobal('fetch', fakeFetch);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ['Date'] });
  await start();
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
beforeEach(() => {
  phones = [phone('u1')];
  shared = { 'c-u1': [hearing('2026-12-14')] };
  priv = {};
  pushAnswer = () => 201;
  dbAnswer = () => undefined;
  calls = [];
  pushed = [];
  mostAtOnce = 0;
});

describe('sending', () => {
  it('sends once, and the runs after it send nothing', async () => {
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ phones: 1, due: 1, sent: 1, failed: 0 });
    expect(sentOf('u1')).toEqual(['2026-12-14:eve']);
    expect((await run(pkt('2026-12-13', '20:37'))).body).toMatchObject({ due: 0, sent: 0 });
    expect(pushed).toHaveLength(1);
    expect(told()).toHaveLength(0);
  });

  it('an evening reminder is not delivered after midnight; a morning one keeps its 12 hours', async () => {
    await run(pkt('2026-12-13', '20:07'));
    await run(pkt('2026-12-14', '07:07'));
    expect(pushed.map((p) => p.ttl)).toEqual([(3 * 60 + 53) * 60, 12 * 3600]);
  });

  it.each([429, 503, 'down'] as const)('tries again at the next run when the push service answers %s', async (answer) => {
    pushAnswer = () => answer;
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ sent: 0, failed: 1 });
    expect(sentOf('u1')).toEqual([]);
    pushAnswer = () => 201;
    expect((await run(pkt('2026-12-13', '20:37'))).body).toMatchObject({ sent: 1, failed: 0 });
    expect(sentOf('u1')).toEqual(['2026-12-14:eve']);
  });

  it('does not keep trying a phone that will never take it, and forgets one that is gone', async () => {
    phones = [phone('u1'), phone('u2', { p256dh: 'A'.repeat(87) }), phone('u3')];
    for (const u of ['u2', 'u3']) shared[`c-${u}`] = [hearing('2026-12-14')];
    pushAnswer = (e) => (e.endsWith('u1') ? 400 : 410);
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ failed: 2, gone: 1 });
    expect(phones.map((p) => p.user_id)).toEqual(['u1', 'u2']);
    expect((await run(pkt('2026-12-13', '20:37'))).body).toMatchObject({ due: 0 });
  });

  it('a phone whose record cannot be written does not stop the others', async () => {
    phones = [phone('u1'), phone('u2')];
    shared['c-u2'] = [hearing('2026-12-14')];
    dbAnswer = (method, path) => (method === 'PATCH' && path.endsWith('u1') ? 500 : undefined);
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ sent: 1, failed: 1 });
    expect(pushed.map((p) => p.endpoint)).toEqual([phone('u2').endpoint]);
  });
});

describe('one person’s saved data', () => {
  it('cannot stop anyone else’s reminder', async () => {
    phones = [phone('u0'), phone('u1')];
    shared['c-u0'] = [{ nextHearing: '+275760-09-13T00:00:00.000Z' }, { nextHearing: '2026-12-14', courtId: { toString: 1, valueOf: 1 } }];
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ sent: 2 });
  });
});

describe('private cases that cannot be read', () => {
  beforeEach(() => {
    priv = { u1: [hearing('2026-12-14', 'shc')] };
  });
  const privateRead = (answer: number | 'down') => (_m: string, path: string) => (path.startsWith('user_private_data') ? answer : undefined);

  it.each([503, 'down'] as const)('a passing failure (%s) leaves the reminder for the next run, with the right number', async (answer) => {
    dbAnswer = privateRead(answer);
    await run(pkt('2026-12-13', '20:07'));
    expect(pushed).toHaveLength(0);
    expect(sentOf('u1')).toEqual([]);
    dbAnswer = () => undefined;
    expect((await run(pkt('2026-12-13', '20:37'))).body).toMatchObject({ due: 1, sent: 1 });
  });

  it('no right to read them: the shared hearings still go out, and the operator is told', async () => {
    dbAnswer = privateRead(403);
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ sent: 1 });
    expect(told()[0].body).toMatchObject({ p_page: 'hearing reminders', p_message: expect.stringContaining('user_private_data: HTTP 403') });
  });

  it('a project without the private store is not a fault', async () => {
    dbAnswer = privateRead(404);
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ sent: 1 });
    expect(told()).toHaveLength(0);
  });
});

describe('many people', () => {
  it('reads and sends in batches: every phone is reached, and no address is too long', async () => {
    const users = Array.from({ length: 1200 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
    phones = users.map((u) => phone(u));
    shared = Object.fromEntries(users.map((u) => [`c-${u}`, [hearing('2026-12-14')]]));
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ phones: 1200, due: 1200, sent: 1200 });
    expect(mostAtOnce).toBeGreaterThan(1);
    expect(mostAtOnce).toBeLessThanOrEqual(20);
  }, 30_000);

  it('one batch that cannot be read does not stop the others', async () => {
    const users = Array.from({ length: 120 }, (_, i) => `u${String(i).padStart(3, '0')}`);
    phones = users.map((u) => phone(u));
    shared = Object.fromEntries(users.map((u) => [`c-${u}`, [hearing('2026-12-14')]]));
    dbAnswer = (_m, path) => (path.startsWith('members') && path.includes('"u000"') ? 500 : undefined);
    const { status, body } = await run(pkt('2026-12-13', '20:07'));
    expect(status).toBe(500);
    expect(body.sent).toBeGreaterThan(0);
    dbAnswer = () => undefined;
    expect((await run(pkt('2026-12-13', '20:37'))).body.sent).toBe(120 - Number(body.sent));
  });

  it('reads no cases when nothing is due', async () => {
    expect((await run(pkt('2026-12-14', '03:07'))).body).toMatchObject({ phones: 1, due: 0 });
    expect(calls.filter((c) => /^(members|chamber_data|user_private_data)/.test(c.path))).toHaveLength(0);
  });
});

describe('telling the operator', () => {
  it('counts failures in the error list, with no names, and with the public key', async () => {
    pushAnswer = () => 503;
    await run(pkt('2026-12-13', '20:07'));
    expect(told()).toHaveLength(1);
    expect(told()[0].body).toMatchObject({ p_page: 'hearing reminders', p_message: '1 of 1 reminders could not be delivered.' });
    expect(told()[0].key).toBe('public-key');
  });

  it('a run that cannot start is told too, and answers 500', async () => {
    dbAnswer = (_m, path) => (path.startsWith('push_subscriptions') ? 503 : undefined);
    expect((await run(pkt('2026-12-13', '20:07'))).status).toBe(500);
    expect(told()[0].body).toMatchObject({ p_message: expect.stringContaining('push_subscriptions: HTTP 503') });
  });

  it('a sending key that cannot be used stops the run before anyone is marked as told', async () => {
    const good = env.VAPID_PUBLIC_KEY;
    env.VAPID_PUBLIC_KEY = 'AAAA';
    await start();
    expect((await run(pkt('2026-12-13', '20:07'))).status).toBe(500);
    expect(told()).toHaveLength(1);
    env.VAPID_PUBLIC_KEY = good;
    await start();
    expect((await run(pkt('2026-12-13', '20:37'))).body).toMatchObject({ sent: 1 });
  });

  it('every run is noted for the database’s own watch, and a database without it changes nothing', async () => {
    await run(pkt('2026-12-14', '03:07'));
    expect(calls.at(-1)).toMatchObject({ path: 'rpc/push_run_done', body: { p_good: true, p_note: '' }, key: 'service-key' });
    pushAnswer = () => 503;
    dbAnswer = (_m, path) => (path.startsWith('rpc/') ? 404 : undefined);
    expect((await run(pkt('2026-12-13', '20:07'))).body).toMatchObject({ failed: 1 });
    expect(calls.at(-1)).toMatchObject({ path: 'rpc/push_run_done', body: { p_good: false } });
  });

  it('the names used are the ones the database has', () => {
    const has = (file: string, head: string) => readFileSync(`supabase/${file}.sql`, 'utf8').includes(`create or replace function public.${head}`);
    expect(has('admin', 'report_error(p_page text, p_message text, p_stack text, p_agent text, p_release text)')).toBe(true);
    expect(has('stage1-2026-12', 'push_run_done(p_good boolean, p_note text)')).toBe(true);
  });
});
