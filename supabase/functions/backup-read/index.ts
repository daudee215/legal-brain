/**
 * Wakeel Pro: read-only window for the nightly off-site backup (scripts/backup/offsite-backup.mjs).
 *
 * The backup runs on GitHub. Instead of giving GitHub the all-powerful service role key, GitHub holds a
 * separate BACKUP_TOKEN, and this function (which already has the service key inside Supabase) answers
 * only the reads a backup needs: the backed-up tables, the chamber-files listing, and single file downloads.
 * It can never write, delete, or read any other table.
 *
 * SETUP (operator, once):
 *   npx supabase functions deploy backup-read --no-verify-jwt --project-ref <project-ref>
 *   The same random 64-hex-character token in two places, never committed:
 *     npx supabase secrets set BACKUP_TOKEN=<token> --project-ref <project-ref>
 *     gh secret set BACKUP_TOKEN
 *
 * Request:  POST { method: "GET" | "POST", path: "/rest/v1/…" | "/storage/v1/…", range?: "0-499", body?: string }
 *           with header  x-backup-token: <token>
 * Response: the upstream response (status, body, content-type) · 401 wrong token · 403 path not allowed · 503 not set up
 */

const URL_BASE = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const TOKEN = Deno.env.get('BACKUP_TOKEN') ?? '';

// Keep in step with TABLES and BUCKET in scripts/backup/offsite-backup.mjs.
const TABLES = 'chambers|members|invites|chamber_data|chamber_billing|chamber_activity|status_links|user_private|user_private_data';
const ALLOWED: Array<[string, RegExp]> = [
  ['GET', new RegExp(`^/rest/v1/(?:${TABLES})\\?select=\\*&order=[a-z_,]+$`)],
  ['POST', /^\/storage\/v1\/object\/list\/chamber-files$/],
  ['GET', /^\/storage\/v1\/object\/chamber-files\/(?!.*(?:^|\/)\.\.(?:\/|$))[^?#]+$/],
];

function sameToken(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const reply = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (!URL_BASE || !SERVICE || TOKEN.length < 32) return reply(503, 'not set up');
  if (req.method !== 'POST') return reply(405, 'POST only');
  if (!sameToken(req.headers.get('x-backup-token') ?? '', TOKEN)) return reply(401, 'wrong token');

  let ask: { method?: string; path?: string; range?: string; body?: string };
  try {
    ask = await req.json();
  } catch {
    return reply(400, 'bad json');
  }
  const method = ask.method === 'POST' ? 'POST' : 'GET';
  const path = String(ask.path ?? '');
  if (!ALLOWED.some(([m, re]) => m === method && re.test(path))) return reply(403, 'path not allowed');

  const headers: Record<string, string> = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` };
  if (ask.range && /^\d{1,9}-\d{1,9}$/.test(ask.range)) {
    headers.Range = ask.range;
    headers['Range-Unit'] = 'items';
  }
  if (method === 'POST') headers['Content-Type'] = 'application/json';

  const upstream = await fetch(`${URL_BASE}${path}`, { method, headers, body: method === 'POST' ? String(ask.body ?? '{}') : undefined });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream' },
  });
});
