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
 * of chamber_data and user_private_data. Messages carry counts and court names only, never a client or case.
 *
 * SETUP (operator, once): docs/push-reminders.md
 *   npx supabase functions deploy push-reminders --no-verify-jwt --project-ref <project-ref>
 *   npx supabase secrets set PUSH_CRON_TOKEN=<random> VAPID_PUBLIC_KEY=<…> VAPID_PRIVATE_KEY=<…> --project-ref <project-ref>
 */
import { COURT_NAMES } from '../_shared/courtNames.ts';
import { planReminders, testNote, withSent, type CaseLite, type PushRow, isPushService } from '../_shared/pushPlan.ts';
import { importP256, sendPush, type EcdhKeys } from '../_shared/webpush.ts';

const URL_BASE = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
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

async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${URL_BASE}/rest/v1/${path}`, { ...init, headers: { ...svc, 'content-type': 'application/json', ...(init.headers ?? {}) } });
  if (!res.ok) throw new Error(`${path.split('?')[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (res.status === 204 ? null : await res.json()) as T;
}

const inList = (ids: string[]) => `in.(${ids.map((id) => `"${id.replace(/"/g, '')}"`).join(',')})`;

/** Each person's visible cases: the shared cases of every chamber they belong to, plus their own private ones. */
async function casesByUser(userIds: string[]): Promise<Map<string, CaseLite[]>> {
  const out = new Map<string, CaseLite[]>();
  if (userIds.length === 0) return out;
  const members = await rest<{ user_id: string; chamber_id: string }[]>(`members?select=user_id,chamber_id&user_id=${inList(userIds)}`);
  const chamberIds = [...new Set(members.map((m) => m.chamber_id))];
  const shared = chamberIds.length ? await rest<{ chamber_id: string; cases: CaseLite[] | null }[]>(`chamber_data?select=chamber_id,cases:data->cases&chamber_id=${inList(chamberIds)}`) : [];
  let priv: { user_id: string; chamber_id: string; cases: CaseLite[] | null }[] = [];
  try {
    priv = await rest(`user_private_data?select=user_id,chamber_id,cases:data->cases&user_id=${inList(userIds)}`);
  } catch {
    // The private store is optional (supabase/personal.sql); without it there are no private cases.
  }
  const byChamber = new Map(shared.map((s) => [s.chamber_id, Array.isArray(s.cases) ? s.cases : []]));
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

/** Send one note; a subscription the push service says is gone (404, 410) is deleted. */
async function deliver(row: PushRow, note: unknown, ttl: number): Promise<number> {
  // Only the browsers' push services: a row pointing anywhere else is removed, never called.
  if (!isPushService(row.endpoint)) {
    await rest(`push_subscriptions?endpoint=eq.${encodeURIComponent(row.endpoint)}`, { method: 'DELETE' });
    return 410;
  }
  const status = await sendPush(row, JSON.stringify(note), await vapid(), { ttl });
  if (status === 404 || status === 410) await rest(`push_subscriptions?endpoint=eq.${encodeURIComponent(row.endpoint)}`, { method: 'DELETE' });
  return status;
}

async function runDue(now: Date) {
  const rows = await rest<PushRow[]>(`push_subscriptions?select=${ROW}&enabled=eq.true`);
  const cases = await casesByUser([...new Set(rows.map((r) => r.user_id))]);
  const plan = planReminders(rows, (u) => cases.get(u) ?? [], COURT_NAMES, now);
  let sent = 0;
  let gone = 0;
  let failed = 0;
  for (const p of plan) {
    // Record first, then send: a crash between the two loses one reminder rather than sending it twice.
    p.row.sent = withSent(p.row.sent, p.due.key);
    await rest(`push_subscriptions?endpoint=eq.${encodeURIComponent(p.row.endpoint)}`, { method: 'PATCH', body: JSON.stringify({ sent: p.row.sent }) });
    try {
      const status = await deliver(p.row, p.note, 12 * 3600);
      if (status >= 200 && status < 300) sent++;
      else if (status === 404 || status === 410) gone++;
      else failed++;
    } catch {
      failed++;
    }
  }
  return { phones: rows.length, due: plan.length, sent, gone, failed };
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
      return reply(200, await runDue(new Date()));
    }
    const body = (await req.json().catch(() => ({}))) as { test?: boolean };
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (body.test === true && jwt) return await sendTest(jwt);
    return reply(400, { error: 'nothing to do' });
  } catch (e) {
    return reply(500, { error: String((e as Error).message ?? e).slice(0, 300) });
  }
});
