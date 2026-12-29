/**
 * Wakeel Pro: hearing reminders as phone notifications (Web Push), even when the app is closed.
 *
 * Two ways in:
 *  1. The database scheduler (pg_cron, every half hour; supabase/push-cron.sql) calls with header
 *     `x-push-token: <PUSH_CRON_TOKEN>`. Every phone with reminders on gets tomorrow's hearings from its evening
 *     hour and today's from its morning hour, once each (see ../_shared/pushPlan.ts).
 *  2. A signed-in person calls with their own session and body {"test": true}: one test message to their own
 *     phones, so they can see reminders work.
 *
 * Reads with the service key, which never leaves Supabase: push_subscriptions, members, and only the `cases`
 * of chamber_data and user_private_data. Messages carry the day, counts and court names only, never a client or case.
 *
 * When a run goes wrong, a line goes on the operator's error list (report_error in supabase/admin.sql). Every run is
 * also noted with push_run_done (supabase/stage1-2026-12.sql), so the database can tell when the runs stop.
 *
 * SETUP (operator, once): docs/push-reminders.md
 *   npx supabase functions deploy push-reminders --no-verify-jwt --project-ref <project-ref>
 *   npx supabase secrets set PUSH_CRON_TOKEN=<random> VAPID_PUBLIC_KEY=<…> VAPID_PRIVATE_KEY=<…> --project-ref <project-ref>
 */
import { COURT_NAMES } from '../_shared/courtNames.ts';
import {
  chunks, dueSlots, isPushService, planReminders, runNote, secondsLeftToday, temporary, testNote, withSent,
  type CaseLite, type Planned, type PushRow, type RunResult,
} from '../_shared/pushPlan.ts';
import { importP256, sendPush, type EcdhKeys } from '../_shared/webpush.ts';

const URL_BASE = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const PUBLIC = Deno.env.get('SUPABASE_ANON_KEY') || SERVICE;
const TOKEN = Deno.env.get('PUSH_CRON_TOKEN') ?? '';
const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const VAPID_PRIVATE = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'https://wakeelpropk.com';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS } });

function sameToken(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const svc = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` };

/** The database refused a request, or gave no answer (status 0). */
class RestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const table = path.split('?')[0];
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, {
    signal: AbortSignal.timeout(30_000),
    ...init,
    headers: { ...svc, 'content-type': 'application/json', ...(init.headers ?? {}) },
  }).catch(() => {
    throw new RestError(`${table}: no answer`, 0);
  });
  if (!res.ok) throw new RestError(`${table}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`, res.status);
  return (res.status === 204 ? null : await res.json()) as T;
}

const PAGE = 500;
/** Every row of a read. The database gives at most 1,000 at a time, without saying that there are more. */
async function readAll<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (;;) {
    const page = await rest<T[]>(`${path}&limit=${PAGE}&offset=${out.length}`);
    out.push(...page);
    if (page.length < PAGE) return out;
  }
}

const inList = (ids: string[]) => `in.(${ids.map((id) => `"${id.replace(/"/g, '')}"`).join(',')})`;

/** People whose cases are read together: every id is part of the address, which must stay well under 16,000 characters. */
const PEOPLE = 50;
/** Chambers read together. Fewer, because one chamber's data can be large. */
const CHAMBERS = 10;
/** Reminders sent at the same time. */
const SENDS = 10;

/** Each person's visible cases: the shared cases of every chamber they belong to, plus their own private ones. */
async function casesByUser(userIds: string[], problems: Set<string>): Promise<Map<string, CaseLite[]>> {
  const out = new Map<string, CaseLite[]>();
  const people = `user_id=${inList(userIds)}&order=user_id,chamber_id`;
  const members = await readAll<{ user_id: string; chamber_id: string }>(`members?select=user_id,chamber_id&${people}`);
  const byChamber = new Map<string, CaseLite[]>();
  for (const ids of chunks([...new Set(members.map((m) => m.chamber_id))], CHAMBERS)) {
    const shared = await rest<{ chamber_id: string; cases: CaseLite[] | null }[]>(`chamber_data?select=chamber_id,cases:data->cases&chamber_id=${inList(ids)}`);
    for (const s of shared) byChamber.set(s.chamber_id, Array.isArray(s.cases) ? s.cases : []);
  }
  let priv: { user_id: string; chamber_id: string; cases: CaseLite[] | null }[] = [];
  try {
    priv = await readAll(`user_private_data?select=user_id,chamber_id,cases:data->cases&${people}`);
  } catch (e) {
    const status = e instanceof RestError ? e.status : 0;
    // A passing fault: leave these people for the next run rather than tell them of too few hearings.
    if (temporary(status)) throw e;
    // 404: the private store is optional (supabase/personal.sql). Anything else will not pass by itself, so the shared
    // hearings still go out and the operator is told.
    if (status !== 404) problems.add((e as Error).message);
  }
  for (const m of members) out.set(m.user_id, [...(out.get(m.user_id) ?? []), ...(byChamber.get(m.chamber_id) ?? [])]);
  for (const p of priv) if (Array.isArray(p.cases)) out.set(p.user_id, [...(out.get(p.user_id) ?? []), ...p.cases]);
  return out;
}

let vapidKeys: EcdhKeys | null = null;
async function vapid() {
  vapidKeys ??= await importP256(VAPID_PRIVATE, VAPID_PUBLIC, 'ECDSA');
  return { keys: vapidKeys, subject: SUBJECT };
}

const ROW = 'endpoint,user_id,p256dh,auth,lang,evening_hour,morning_hour,sent';

const phoneAt = (row: PushRow) => `push_subscriptions?endpoint=eq.${encodeURIComponent(row.endpoint)}`;
/** If this fails, the push service says the same next time and it is tried again. */
const forget = (row: PushRow) => rest(phoneAt(row), { method: 'DELETE' }).catch(() => {});

/** Send one note; a subscription the push service says is gone (404, 410) is deleted. */
async function deliver(row: PushRow, note: unknown, ttl: number): Promise<number> {
  // Only the browsers' push services: a row pointing anywhere else is removed, never called.
  if (!isPushService(row.endpoint)) {
    await forget(row);
    return 410;
  }
  const status = await sendPush(row, JSON.stringify(note), await vapid(), { ttl });
  if (status === 404 || status === 410) await forget(row);
  return status;
}

/** Send one reminder that is due, and count how it went. Never throws: one phone must not stop the others. */
async function remind({ row, due, note }: Planned, ttl: number, r: RunResult): Promise<void> {
  const before = row.sent ?? [];
  const record = (sent: string[]) => rest(phoneAt(row), { method: 'PATCH', body: JSON.stringify({ sent }) });
  try {
    // Record first, then send: a crash between the two loses one reminder rather than sending it twice.
    await record(withSent(before, due.key));
    const status = await deliver(row, note, ttl);
    if (status >= 200 && status < 300) r.sent++;
    else if (status === 404 || status === 410) r.gone++;
    else {
      r.failed++;
      // Not taken, for a reason that may pass: the next run tries again. If this one did arrive after all, the second
      // has the same tag and replaces it.
      if (temporary(status)) await record(before).catch(() => {});
    }
  } catch {
    r.failed++;
  }
}

async function runDue(now: Date): Promise<RunResult> {
  const r: RunResult = { phones: 0, due: 0, sent: 0, gone: 0, failed: 0, skipped: [], problems: [] };
  const problems = new Set<string>();
  const skipped = new Set<string>();
  // An evening note ends with the day: the morning one covers a phone that was off all night.
  const ttl = Math.min(12 * 3600, secondsLeftToday(now));
  try {
    await vapid(); // A sending key that cannot be used stops here, before anyone is marked as told.
    const all = await readAll<PushRow>(`push_subscriptions?select=${ROW}&enabled=eq.true&order=endpoint`);
    r.phones = all.length;
    const rows = all.filter((row) => dueSlots(row, now).length > 0);
    for (const people of chunks([...new Set(rows.map((row) => row.user_id))], PEOPLE)) {
      try {
        const cases = await casesByUser(people, problems);
        const plan = planReminders(rows.filter((row) => people.includes(row.user_id)), (u) => cases.get(u) ?? [], COURT_NAMES, now, (u) => skipped.add(u));
        r.due += plan.length;
        for (const group of chunks(plan, SENDS)) await Promise.all(group.map((p) => remind(p, ttl, r)));
      } catch (e) {
        // These people are not marked as told, so the next run tries them again.
        problems.add(String((e as Error).message ?? e).slice(0, 300));
      }
    }
  } catch (e) {
    problems.add(String((e as Error).message ?? e).slice(0, 300));
  }
  return { ...r, skipped: [...skipped], problems: [...problems] };
}

/** Tell the operator what went wrong, and note the run. Neither may get in the way of the reminders. */
async function report(r: RunResult): Promise<void> {
  const { good, note } = runNote(r);
  if (note) {
    console.error(`push-reminders: ${note}`);
    await rest('rpc/report_error', {
      method: 'POST',
      headers: { apikey: PUBLIC, Authorization: `Bearer ${PUBLIC}` },
      body: JSON.stringify({ p_page: 'hearing reminders', p_message: note, p_stack: '', p_agent: '', p_release: '' }),
    }).catch(() => {});
  }
  await rest('rpc/push_run_done', { method: 'POST', body: JSON.stringify({ p_good: good, p_note: note }) }).catch(() => {});
}

async function sendTest(jwt: string) {
  const res = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { apikey: SERVICE, Authorization: `Bearer ${jwt}` } });
  if (!res.ok) return reply(401, { error: 'sign in first' });
  const user = (await res.json()) as { id?: string };
  if (!user.id) return reply(401, { error: 'sign in first' });
  const rows = await rest<PushRow[]>(`push_subscriptions?select=${ROW}&enabled=eq.true&user_id=eq.${encodeURIComponent(user.id)}`);
  if (rows.length === 0) return reply(404, { error: 'reminders are not on for this account' });
  let sent = 0;
  for (const row of rows) {
    const status = await deliver(row, testNote(row.lang === 'ur' ? 'ur' : 'en'), 600).catch(() => 0);
    if (status >= 200 && status < 300) sent++;
  }
  return reply(sent ? 200 : 502, { phones: rows.length, sent });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (!URL_BASE || !SERVICE || TOKEN.length < 32 || !VAPID_PUBLIC || !VAPID_PRIVATE) return reply(503, { error: 'not set up' });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  try {
    const token = req.headers.get('x-push-token');
    if (token !== null) {
      if (!sameToken(token, TOKEN)) return reply(401, { error: 'wrong token' });
      const result = await runDue(new Date());
      await report(result);
      return reply(result.problems.length ? 500 : 200, result);
    }
    const body = (await req.json().catch(() => ({}))) as { test?: boolean };
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (body.test === true && jwt) return await sendTest(jwt);
    return reply(400, { error: 'nothing to do' });
  } catch (e) {
    return reply(500, { error: String((e as Error).message ?? e).slice(0, 300) });
  }
});
