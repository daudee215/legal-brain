/** Signing in, staying signed in without signal, switching chamber and signing out, with the real Supabase client and a pretend server behind fetch. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
});

import { ChamberSetup } from '../../src/components/shell/CloudGate';
import { CloudProvider, useCloud } from '../../src/components/shell/CloudProvider';
import { RoleProvider } from '../../src/components/shell/RoleProvider';
import { ThemeProvider } from '../../src/components/shell/ThemeProvider';
import { Topbar } from '../../src/components/shell/Topbar';
import { LanguageProvider } from '../../src/lib/i18n';
import { DeviceBanner } from '../../src/components/shell/DeviceBanner';
import { friendlyError, storedLogin, supabase } from '../../src/lib/cloud/client';
import { supabaseFiles } from '../../src/lib/cloud/storage';
import { currentUser, leaveChamber, myChambers } from '../../src/lib/cloud/chamber';
import { needsMfa } from '../../src/lib/cloud/mfa';
import { getSyncStatus, hasUnsyncedChanges, keptUnsent, stopSync } from '../../src/lib/cloud/sync';
import { getDb, getMode, startFresh, updateDb } from '../../src/lib/store';
import { samplePractice as seed } from '../fixtures/samplePractice';
import type { Case } from '../../src/types';

const kase = (id: string): Case => ({ ...structuredClone(seed.cases[0]), id, title: `Case ${id}` });
const cases = () => getDb().cases.map((c) => c.id).sort();

// ── Pretend server ───────────────────────────────────────────────────────────
type Doc = { data: Record<string, unknown>; version: number };
interface Srv {
  net: 'ok' | 'down';
  /** The refresh token is refused (login ended from another device). */
  refuse: boolean;
  members: { chamber_id: string; user_id: string; role: string; name: string; email: string }[];
  names: Record<string, string>;
  docs: Record<string, Doc>;
  fail: (path: string, body: string) => boolean;
  asked: string[];
  /** user_private_data rows. */
  priv: Record<string, unknown>[];
  /** create_chamber works but its reply is lost. */
  loseReply: boolean;
}
let srv: Srv;

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let serial = 0;
function session(id: string, o: { expired?: boolean; aal?: string; mfa?: boolean; sid?: string } = {}) {
  const exp = Math.floor(Date.now() / 1000) + (o.expired ? -100 : 3600);
  const sid = o.sid ?? `s-${id}-${++serial}`;
  return {
    access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: id, exp, aal: o.aal ?? 'aal1', session_id: sid })}.x`,
    refresh_token: `r-${id}-${sid}-${++serial}`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: { id, email: `${id}@example.com`, user_metadata: { name: id }, factors: o.mfa ? [{ id: 'f', factor_type: 'totp', status: 'verified' }] : [], app_metadata: {}, aud: 'authenticated', created_at: '' },
  };
}
const logIn = (id: string, o: Parameters<typeof session>[1] = {}) => window.localStorage.setItem('lb.auth', JSON.stringify(session(id, o)));

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url);
  const body = String(init?.body ?? '');
  srv.asked.push(`${init?.method ?? 'GET'} ${url.pathname}`);
  if (srv.net === 'down' || srv.fail(url.pathname, body)) throw new TypeError('Failed to fetch');
  const bearer = (new Headers(init?.headers).get('authorization') ?? '').replace('Bearer ', '');
  let me = '';
  try {
    me = JSON.parse(atob(bearer.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
  } catch {
    /* not signed in */
  }
  if (url.pathname.endsWith('/auth/v1/token')) {
    if (srv.refuse) return json(400, { error_code: 'refresh_token_not_found', code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
    const [, id, sid] = JSON.parse(body).refresh_token.match(/^r-(\w+)-(s-.*)-\d+$/)!;
    return json(200, session(id, { sid }));
  }
  if (url.pathname.endsWith('/auth/v1/logout')) return new Response(null, { status: 204 });
  const eq = (k: string) => url.searchParams.get(k)?.replace('eq.', '');
  const inIt = (c?: string) => srv.members.some((m) => m.chamber_id === c && m.user_id === me);
  const table = url.pathname.split('/rest/v1/')[1];
  const one = new Headers(init?.headers).get('accept')?.includes('pgrst.object');
  const send = (rows: unknown[]) => json(200, one ? rows[0] : rows);
  if (table === 'members' && init?.method === 'DELETE') {
    srv.members = srv.members.filter((m) => !(m.chamber_id === eq('chamber_id') && m.user_id === eq('user_id')));
    return new Response(null, { status: 204 });
  }
  if (table === 'members') {
    const rows = srv.members.filter((m) => inIt(m.chamber_id) && (!eq('user_id') || m.user_id === eq('user_id')) && (!eq('chamber_id') || m.chamber_id === eq('chamber_id')));
    return send(rows.map((m) => ({ ...m, chambers: { name: srv.names[m.chamber_id] } })));
  }
  if (table === 'chambers') return send(inIt(eq('id')) ? [{ id: eq('id'), name: srv.names[eq('id')!] }] : []);
  if (table === 'chamber_data' || table === 'chamber_billing') {
    const id = eq('chamber_id')!;
    return send(inIt(id) ? [srv.docs[`${id}.${table === 'chamber_data' ? 'data' : 'billing'}`]] : []);
  }
  if (table === 'rpc/create_chamber') {
    const id = `new${srv.members.length}`;
    srv.names[id] = JSON.parse(body).p_name;
    srv.members.push({ chamber_id: id, user_id: me, role: 'senior', name: 'x', email: '' });
    srv.docs[`${id}.data`] = { data: {}, version: 1 };
    srv.docs[`${id}.billing`] = { data: {}, version: 1 };
    if (srv.loseReply) throw new TypeError('Failed to fetch');
    return json(200, id);
  }
  if (table === 'rpc/save_chamber_doc') {
    const { p_chamber, p_kind, p_data, p_expected } = JSON.parse(body);
    const d = srv.docs[`${p_chamber}.${p_kind}`];
    if (d.version !== p_expected) return json(200, -1);
    srv.docs[`${p_chamber}.${p_kind}`] = { data: p_data, version: p_expected + 1 };
    return json(200, p_expected + 1);
  }
  if (table?.startsWith('rpc/')) return json(404, { code: 'PGRST202', message: 'Could not find the function' });
  if (table === 'user_private_data') {
    const mark = eq('data->>savedAt');
    const mine = (r: Record<string, unknown>) =>
      r.user_id === me && r.user_id === (eq('user_id') ?? me) && (!eq('chamber_id') || r.chamber_id === eq('chamber_id')) && (!mark || ((r.data as { savedAt?: string }).savedAt ?? 'is.null') === mark);
    if (init?.method === 'POST') {
      const row = JSON.parse(body);
      if (!inIt(row.chamber_id)) return json(403, { code: '42501', message: 'new row violates row-level security policy' });
      if (srv.priv.some((r) => r.user_id === row.user_id && r.chamber_id === row.chamber_id)) return json(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
      srv.priv.push(row);
      return json(201, [{ chamber_id: row.chamber_id }]);
    }
    if (init?.method === 'PATCH') {
      const hit = srv.priv.filter(mine);
      srv.priv = srv.priv.map((r) => (hit.includes(r) ? { ...r, ...JSON.parse(body) } : r));
      return json(200, hit.map((r) => ({ chamber_id: r.chamber_id })));
    }
    if (init?.method === 'DELETE') srv.priv = srv.priv.filter((r) => !mine(r));
    return init?.method === 'DELETE' ? new Response(null, { status: 204 }) : send(srv.priv.filter(mine));
  }
  return send([]); // push rows
}
const serverCases = (c: string) => ((srv.docs[`${c}.data`].data.cases as Case[]) ?? []).map((x) => x.id).sort();

// ── The app ──────────────────────────────────────────────────────────────────
let cloud: ReturnType<typeof useCloud>;
function Probe() {
  cloud = useCloud();
  return cloud.view === 'choose' ? <ChamberSetup /> : <p>view: {cloud.view}</p>;
}
const wait = (ms = 200) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
async function openApp() {
  const r = render(
    <CloudProvider>
      <DeviceBanner />
      <Probe />
    </CloudProvider>,
  );
  await wait();
  return r;
}
/** Close the app, then open it again later: nothing in memory is left, the browser's storage is. */
async function reopen(r: { unmount: () => void }, change?: () => void) {
  const all = { ...window.localStorage };
  r.unmount();
  stopSync();
  window.localStorage.clear();
  for (const [k, v] of Object.entries(all)) window.localStorage.setItem(k, v);
  change?.();
  return openApp();
}
const expire = () => {
  const x = JSON.parse(window.localStorage.getItem('lb.auth')!);
  window.localStorage.setItem('lb.auth', JSON.stringify({ ...x, expires_at: Math.floor(Date.now() / 1000) - 100 }));
};
const signalBack = async () => {
  srv.net = 'ok';
  window.dispatchEvent(new Event('online'));
  await wait(120_000);
};

let clock = Date.parse('2026-12-20T08:00:00Z');
beforeEach(() => {
  vi.useFakeTimers({ now: (clock += 3_600_000) });
  window.localStorage.clear();
  window.sessionStorage.clear();
  srv = {
    net: 'ok',
    refuse: false,
    members: [
      { chamber_id: 'c1', user_id: 'ayesha', role: 'senior', name: 'Ayesha', email: 'a@example.com' },
      { chamber_id: 'c9', user_id: 'bilal', role: 'senior', name: 'Bilal', email: 'b@example.com' },
    ],
    names: { c1: 'Khan & Associates', c2: 'Second Chamber', c9: 'Bilal Law' },
    docs: Object.fromEntries(
      ['c1', 'c2', 'c9'].flatMap((c) => [
        [`${c}.data`, { data: { cases: [kase(`${c}-case`)] }, version: 2 }],
        [`${c}.billing`, { data: {}, version: 1 }],
      ]),
    ),
    fail: () => false,
    asked: [],
    priv: [],
    loseReply: false,
  };
  vi.stubGlobal('fetch', vi.fn(fakeFetch));
  vi.stubGlobal(
    'WebSocket',
    class {
      readyState = 0;
      close() {}
      send() {}
    },
  );
});
afterEach(async () => {
  stopSync();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('opening the app without signal after the login ran out (about an hour)', () => {
  it('shows the saved chamber at once, stays signed in, and sends later work when the signal is back', async () => {
    logIn('ayesha');
    const first = await openApp();
    expect(cloud.view).toBe('on');
    await reopen(first, () => {
      expire();
      srv.net = 'down';
    });
    expect(cloud.view).toBe('on');
    expect(cases()).toEqual(['c1-case']);

    await act(async () => updateDb((db) => void db.cases.push(kase('typed-offline'))));
    await wait(120_000); // longer than supabase-js keeps trying
    expect(cloud.view).toBe('on');
    expect(getSyncStatus()).toMatchObject({ status: 'offline', removed: false });
    expect(hasUnsyncedChanges()).toBe(true);
    expect((await currentUser().catch(() => null))?.id).toBe('ayesha');

    await signalBack();
    expect(serverCases('c1')).toEqual(['c1-case', 'typed-offline']);
    expect(getSyncStatus().status).toBe('saved');
  });

  it('says "cannot reach the server", not "create a chamber", when the chamber list cannot be loaded', async () => {
    srv.fail = (p) => p.endsWith('/members');
    logIn('ayesha');
    await openApp();
    await wait(30_000);
    expect(cloud.view).toBe('unreachable');
    srv.fail = () => false;
    await signalBack();
    expect(cloud.view).toBe('on');
  });

  it('still asks for the two-step code', async () => {
    srv.net = 'down';
    logIn('ayesha', { expired: true, mfa: true });
    expect(await needsMfa()).toBe(true);
    logIn('ayesha', { expired: true, mfa: true, aal: 'aal2' });
    expect(await needsMfa()).toBe(false);
  });
});

describe('a login ended from another device', () => {
  it('keeps what was not sent for that person, shows it to nobody else, and sends it when they return', async () => {
    logIn('ayesha');
    const first = await openApp();
    srv.net = 'down';
    await act(async () => updateDb((db) => void db.cases.push(kase('unsent'))));
    await wait(1000);
    const second = await reopen(first, () => {
      expire();
      srv.net = 'ok';
      srv.refuse = true;
    });
    await wait(5000);
    expect(cloud.view).toBe('off');
    expect(storedLogin()).toBeNull();
    expect(getMode()).not.toBe('cloud');
    expect(keptUnsent('ayesha')).toHaveLength(1);

    srv.refuse = false;
    const third = await reopen(second, () => logIn('bilal'));
    expect(cases()).toEqual(['c9-case']);
    expect(serverCases('c9')).toEqual(['c9-case']);

    await reopen(third, () => logIn('ayesha'));
    await wait(2000);
    expect(cases()).toEqual(['c1-case', 'unsent']);
    expect(serverCases('c1')).toEqual(['c1-case', 'unsent']);
    expect(keptUnsent()).toEqual([]);
  });

  it('takes the private items off the device too, unless some were never sent', async () => {
    logIn('ayesha');
    const first = await openApp();
    await act(async () => updateDb((db) => void db.tasks.push({ id: 'quiet', title: 'Quiet task', assigneeId: 'ayesha', done: false, createdAt: '2026-12-20', private: true })));
    await wait(3000);
    const here = () => JSON.stringify({ ...window.localStorage });
    expect(here()).toContain('Quiet task');
    // The login ends while the app is closed.
    const second = await reopen(first, () => window.localStorage.removeItem('lb.auth'));
    expect(cloud.view).toBe('off');
    expect(here()).not.toContain('Quiet task');
    expect(JSON.stringify(srv.priv)).toContain('Quiet task');

    logIn('ayesha');
    const third = await reopen(second);
    srv.net = 'down';
    await act(async () => updateDb((db) => void (db.tasks.find((t) => t.id === 'quiet')!.title = 'Quiet task, changed')));
    await wait(3000);
    await reopen(third, () => window.localStorage.removeItem('lb.auth'));
    expect(here()).toContain('Quiet task, changed');
  });

  it('tells a signed-out person that something is still waiting', async () => {
    logIn('ayesha');
    const r = await openApp();
    srv.net = 'down';
    await act(async () => updateDb((db) => void db.cases.push(kase('unsent'))));
    await wait(1000);
    await act(async () => void (await Promise.all([cloud.signOut(), vi.advanceTimersByTimeAsync(20_000)])));
    expect(cloud.view).toBe('off');
    await reopen(r);
    expect(screen.getByText(/kept on this device: log in with the same account/)).toBeInTheDocument();
  });
});

describe('a connection that shows signal but passes nothing', () => {
  /** The next request to this address is taken and never answered. */
  const hang = (path: string) => {
    let left = 1;
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes(path) || !left--) return fakeFetch(input, init);
      return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('signal is aborted without reason', 'AbortError'))));
    });
  };

  it('a save that never gets an answer counts as offline after a while, and is sent again', async () => {
    logIn('ayesha');
    await openApp();
    hang('/rpc/save_chamber');
    await act(async () => updateDb((db) => void db.cases.push(kase('first'))));
    await wait(5000);
    await act(async () => updateDb((db) => void db.cases.push(kase('second'))));
    await wait(15_000);
    expect(getSyncStatus().status).toBe('saving');
    await wait(6500);
    expect(getSyncStatus().status).toBe('offline');
    await wait(5000);
    expect(serverCases('c1')).toEqual(['c1-case', 'first', 'second']);
    expect(getSyncStatus().status).toBe('saved');
  });

  it('an answer that stops half way ends too; an answer of the assistant may take its time', async () => {
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      if (String(input).includes('/functions/')) return new Promise((done) => setTimeout(() => done(json(200, { ok: true })), 90_000));
      const half = new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('[{"id":')) });
      return new Response(half, { headers: { 'content-type': 'application/json' } });
    });
    const asked = supabase().from('chambers').select('*').retry(false);
    const [r] = await Promise.all([asked, wait(30_000)]);
    expect(r.error?.message).toContain('Failed to fetch (timeout)');
    const [f] = await Promise.all([supabase().functions.invoke('assistant'), wait(95_000)]);
    expect(f.data).toEqual({ ok: true });
  });

  it('an answer with nothing in it (a delete, an update, a sign-out) is an answer, also where the browser gives it an empty body', async () => {
    vi.stubGlobal('fetch', async () => {
      const empty = new Response(new ReadableStream({ start: (c) => c.close() }));
      return Object.defineProperty(empty, 'status', { value: 204 });
    });
    const [r] = await Promise.all([supabase().from('invites').delete().eq('code', 'x'), wait(1000)]);
    expect(r).toMatchObject({ error: null, status: 204 });
  });

  it('an upload that stands still is given up and tried again later; a slow one is not', async () => {
    logIn('ayesha');
    type X = { upload: { onprogress?: (e: object) => void }; onloadend?: () => void; onload?: () => void; status: number };
    const sent: X[] = [];
    vi.stubGlobal(
      'XMLHttpRequest',
      class {
        upload = {};
        status = 200;
        open() {}
        setRequestHeader() {}
        send() {
          sent.push(this as unknown as X);
        }
        abort() {
          (this as unknown as X).onloadend?.();
        }
      },
    );
    const done: string[] = [];
    const up = () => supabaseFiles().upload('c1/doc-a.pdf', new Blob(['x'])).then(() => done.push('sent'), (e: Error) => done.push(e.message));
    void up();
    for (let i = 0; i < 5; i++) {
      await wait(50_000);
      sent[0].upload.onprogress?.({ lengthComputable: true, loaded: i, total: 9 });
    }
    expect(done).toEqual([]);
    sent[0].onload?.();
    sent[0].onloadend?.();
    void up();
    await wait(61_000);
    expect(done).toEqual(['sent', 'Failed to fetch (timeout)']);
  });
});

describe('signing out', () => {
  const out = () => act(async () => void (await Promise.all([cloud.signOut(), vi.advanceTimersByTimeAsync(30_000)])));

  it('works without signal on an expired login, and a late renewal does not sign them back in', async () => {
    logIn('ayesha');
    const r = await openApp();
    await reopen(r, () => {
      expire();
      srv.net = 'down';
    });
    await act(async () => void (await Promise.all([cloud.signOut(), vi.advanceTimersByTimeAsync(9000)])));
    expect(cloud.view).toBe('off');
    expect(storedLogin()).toBeNull();
    expect(await myChambers()).toEqual([]);
    await signalBack();
    expect(storedLogin()).toBeNull();
    expect(cloud.view).toBe('off');
  });

  it('ends only this browser’s login, unless asked for every device', async () => {
    const scopes: (string | null)[] = [];
    const base = fakeFetch;
    vi.stubGlobal('fetch', (i: RequestInfo | URL, init?: RequestInit) => {
      const u = new URL(String(i));
      if (u.pathname.endsWith('/logout')) scopes.push(u.searchParams.get('scope'));
      return base(i, init);
    });
    logIn('ayesha');
    const r = await openApp();
    await out();
    expect(storedLogin()).toBeNull();
    await reopen(r, () => logIn('ayesha'));
    await act(async () => void (await Promise.all([cloud.signOut({ everywhere: true }), vi.advanceTimersByTimeAsync(30_000)])));
    expect(scopes.at(-2)).toBe('others');
    expect(scopes.at(-1)).toBe('local');
  });

  it('stops hearing reminders in this browser, signal or not', async () => {
    const unsubscribe = vi.fn(async () => true);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'https://push.example/1', unsubscribe }) } }) },
    });
    try {
      logIn('ayesha');
      await openApp();
      window.localStorage.setItem('lb.push.nudge.hidden', '1');
      await out();
      expect(unsubscribe).toHaveBeenCalled();
      expect(srv.asked).toContain('DELETE /rest/v1/push_subscriptions');
      expect(window.localStorage.getItem('lb.push.nudge.hidden')).toBeNull();
    } finally {
      delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    }
  });
});

describe('a person in two chambers', () => {
  beforeEach(() => void srv.members.push({ chamber_id: 'c2', user_id: 'ayesha', role: 'junior', name: 'Ayesha', email: '' }));

  it('is asked which one to open, and can switch later', async () => {
    logIn('ayesha');
    await openApp();
    expect(cloud.view).toBe('choose');
    fireEvent.click(screen.getByRole('button', { name: /Second Chamber/ }));
    await wait(1000);
    expect(cloud.view).toBe('on');
    expect(cases()).toEqual(['c2-case']);

    await act(async () => void (await cloud.switchChamber()));
    expect(cloud.view).toBe('choose');
    fireEvent.click(screen.getByRole('button', { name: /Khan & Associates/ }));
    await wait(1000);
    expect(cases()).toEqual(['c1-case']);
  });

  it('stays where they are when the list cannot be loaded', async () => {
    logIn('ayesha');
    await openApp();
    fireEvent.click(screen.getByRole('button', { name: /Second Chamber/ }));
    await wait(1000);
    srv.net = 'down';
    await act(async () => void (await Promise.all([expect(cloud.switchChamber()).rejects.toBeTruthy(), vi.advanceTimersByTimeAsync(30_000)])));
    expect(cloud.view).toBe('on');
  });

  it('is told when they were removed from one, and the other opens', async () => {
    logIn('ayesha');
    await openApp();
    fireEvent.click(screen.getByRole('button', { name: /Second Chamber/ }));
    await wait(1000);
    srv.members = srv.members.filter((m) => m.chamber_id !== 'c2');
    window.dispatchEvent(new Event('focus'));
    await wait(1000);
    expect(cases()).toEqual(['c1-case']);
    expect(screen.getByText('You are no longer a member of Second Chamber.')).toBeInTheDocument();
  });
});

describe('the account menu', () => {
  const openMenu = async () => {
    render(
      <ThemeProvider>
        <CloudProvider>
          <RoleProvider>
            <LanguageProvider>
              <Topbar onMenu={() => {}} onSearch={() => {}} />
              <Probe />
            </LanguageProvider>
          </RoleProvider>
        </CloudProvider>
      </ThemeProvider>,
    );
    await wait(1000);
    if (cloud.view === 'choose') fireEvent.click(screen.getByRole('button', { name: /Khan & Associates/ }));
    await wait(1000);
    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    await wait(1000);
  };

  it('offers "Switch chamber" only to someone in more than one', async () => {
    logIn('ayesha');
    srv.members.push({ chamber_id: 'c2', user_id: 'ayesha', role: 'junior', name: 'Ayesha', email: '' });
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Switch chamber' }));
    await wait(1000);
    expect(screen.getByRole('button', { name: /Second Chamber/ })).toBeInTheDocument();
  });

  it('says in words, on a phone too, that nothing is being saved', async () => {
    logIn('ayesha');
    await openMenu();
    srv.net = 'down';
    await act(async () => updateDb((db) => void db.cases.push(kase('unsent'))));
    await wait(5000);
    const label = screen.getByText('Offline — changes kept on this device');
    expect(label.className.split(' ')).not.toContain('hidden');
  });

  it('asks before signing out when something could not be sent, private or shared, and keeps it either way', async () => {
    logIn('ayesha');
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Switch chamber' })).toBeNull();
    srv.net = 'down';
    await act(async () => updateDb((db) => void db.cases.push(kase('unsent'))));
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    await wait(10_000);
    expect(ask).toHaveBeenCalledWith(expect.stringContaining('They stay on this device'));
    expect(cloud.view).toBe('on');

    ask.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Account' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    await wait(30_000);
    expect(cloud.view).toBe('off');
    expect(keptUnsent('ayesha')).toHaveLength(1);
  });
});

describe('creating a chamber on a bad line', () => {
  const press = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create chamber' }));
    await wait(15_000);
  };
  beforeEach(() => {
    srv.members = [];
    startFresh();
    updateDb((db) => void db.cases.push(kase('from-this-device')));
    logIn('ayesha');
  });
  const fill = () => {
    fireEvent.change(screen.getByLabelText('Chamber name'), { target: { value: 'Khan & Associates' } });
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: 'Ayesha' } });
  };

  it('a copy that stopped half way is finished into the same chamber, also after closing the app', async () => {
    const r = await openApp();
    fill();
    srv.fail = (p, body) => p.endsWith('save_chamber_doc') && body.includes('"billing"');
    await press();
    expect(srv.members).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Copy them now' })).toBeInTheDocument();

    srv.fail = () => false;
    await reopen(r);
    fireEvent.click(screen.getByRole('button', { name: 'Copy them now' }));
    await wait(5000);
    expect(srv.members).toHaveLength(1);
    expect(cloud.view).toBe('on');
    expect(cases()).toEqual(['from-this-device']);
  });

  it('a second press after the reply was lost does not make a second chamber', async () => {
    await openApp();
    fill();
    srv.loseReply = true;
    await press();
    srv.loseReply = false;
    await press();
    expect(srv.members).toHaveLength(1);
    expect(cases()).toEqual(['from-this-device']);
  });
});

describe('private items in a chamber the person was removed from', () => {
  it('are pointed out, and can be brought into the chamber they are in now', async () => {
    srv.priv = [{ user_id: 'ayesha', chamber_id: 'old', data: { cases: [{ ...kase('own-client'), private: true }] }, updated_at: '2026-12-01T00:00:00Z' }];
    logIn('ayesha');
    await openApp();
    await wait(3000);
    expect(cases()).toEqual(['c1-case']);
    expect(screen.getByText(/1 private item\(s\) in a chamber you are no longer in/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bring them here' }));
    await wait(10_000);
    expect(cases()).toEqual(['c1-case', 'own-client']);
    expect(srv.priv.map((r) => r.chamber_id)).toEqual(['c1']);
    expect(serverCases('c1')).toEqual(['c1-case']); // still private
    expect(screen.queryByText(/no longer in/)).toBeNull();
  });
});

describe('a device with no room left', () => {
  it('says that the latest changes are only on this page, until they are saved', async () => {
    logIn('ayesha');
    await openApp();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      await act(async () => updateDb((db) => void db.cases.push(kase('first'))));
      expect(screen.queryByText(/This device is full/)).toBeNull(); // on its way to the server
      await wait(3000);
      expect(serverCases('c1')).toContain('first');
      srv.net = 'down';
      await act(async () => updateDb((db) => void db.cases.push(kase('second'))));
      await wait(3000);
      expect(screen.getByText(/This device is full/)).toBeTruthy();
      await signalBack();
      expect(screen.queryByText(/This device is full/)).toBeNull();
      expect(serverCases('c1')).toContain('second');
    } finally {
      full.mockRestore();
    }
  });
});

describe('leaving a chamber', () => {
  it('sends what is waiting first, and does not leave when that is impossible', async () => {
    logIn('ayesha');
    await openApp();
    await act(async () => updateDb((db) => void db.cases.push(kase('last-edit'))));
    srv.fail = (p) => p.includes('/rpc/save_chamber');
    await act(async () => void (await Promise.all([expect(leaveChamber('c1')).rejects.toThrow(/not saved online yet/), vi.advanceTimersByTimeAsync(20_000)])));
    expect(srv.members.some((m) => m.user_id === 'ayesha')).toBe(true);
    srv.fail = () => false;
    await act(async () => void (await Promise.all([leaveChamber('c1'), vi.advanceTimersByTimeAsync(20_000)])));
    expect(serverCases('c1')).toEqual(['c1-case', 'last-edit']);
    expect(srv.members.some((m) => m.user_id === 'ayesha')).toBe(false);
  });
});

describe('cases that were moved from this device into an account', () => {
  /** A practice kept on this device before there was an account. */
  const deviceCases = (...list: string[]) => {
    startFresh();
    updateDb((db) => void db.cases.push(...list.map(kase)));
  };
  const alone = () => (srv.members = srv.members.filter((m) => m.user_id !== 'ayesha'));
  const move = async () => {
    fireEvent.change(screen.getByPlaceholderText('e.g. Ahmed & Associates'), { target: { value: 'Ayesha Law' } });
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: 'Ayesha' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create chamber' }));
    await wait(5000);
  };
  const bring = () => screen.getByRole<HTMLInputElement>('checkbox', { name: /Bring this device/ });
  const out = () => act(async () => void (await Promise.all([cloud.signOut(), vi.advanceTimersByTimeAsync(30_000)])));

  it('offers to remove the old copy, once they are in the chamber', async () => {
    deviceCases('mine-1');
    alone();
    logIn('ayesha');
    await openApp();
    expect(bring().checked).toBe(true);
    expect(screen.getByText(/^1 case/)).toBeTruthy();
    await move();
    expect(cloud.view).toBe('on');
    expect(serverCases(srv.members.at(-1)!.chamber_id)).toEqual(['mine-1']);
    const sure = vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Remove the old copy' }));
    await wait();
    expect(sure).toHaveBeenCalled();
    expect(window.localStorage.getItem('lb.db.v1')).toBeNull();
    expect(cases()).toEqual(['mine-1']);
    await out();
    expect(getMode()).toBe('new');
    sure.mockRestore();
  });

  it('kept, it is called an old copy after signing out, and the next person does not take it along unasked', async () => {
    deviceCases('mine-1');
    alone();
    logIn('ayesha');
    const r = await openApp();
    await move();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    await out();
    expect(cloud.view).toBe('off');
    await reopen(r);
    expect(screen.getByText(/This is an old copy/)).toBeTruthy();
    expect(screen.queryByText(/saved only in this browser/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove the old copy' })).toBeTruthy();
    // Someone works on in it: it is a practice of its own again.
    await act(async () => updateDb((db) => void db.cases.push(kase('later'))));
    expect(screen.queryByText(/This is an old copy/)).toBeNull();
    expect(screen.getByText(/saved only in this browser/)).toBeTruthy();
  });

  it('the box is not ticked for a practice that was moved before', async () => {
    deviceCases('mine-1');
    alone();
    logIn('ayesha');
    const r = await openApp();
    await move();
    await out();
    logIn('danish');
    await reopen(r);
    expect(bring().checked).toBe(false);
    expect(screen.getByText(/already moved into an account/)).toBeTruthy();
  });

  it('is recognised when they were moved before the app kept a note of it', async () => {
    deviceCases('c1-case');
    logIn('ayesha');
    const r = await openApp();
    await wait(3000);
    expect(screen.getByRole('button', { name: 'Remove the old copy' })).toBeTruthy();
    await reopen(r, () => {
      window.localStorage.removeItem('lb.moved.v1');
      srv.docs['c1.data'].data = { cases: [kase('other')] };
    });
    await wait(3000);
    expect(screen.queryByRole('button', { name: 'Remove the old copy' })).toBeNull();
  });
});

describe('friendlyError', () => {
  it('does not promise that a single failed request will be sent later', () => {
    for (const m of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
      expect(friendlyError(new TypeError(m))).toMatch(/No internet connection/);
      expect(friendlyError(new TypeError(m))).not.toMatch(/kept on this device|will sync/);
    }
  });
});
