/**
 * Wakeel Pro: hands a signed-in lawyer the key to one locked judgment text at a time (scripts/lock-caselaw.mjs),
 * within a daily limit per person (public.caselaw_take in supabase/caselaw-lock.sql).
 *
 * SETUP (operator, once):
 *   1. Run supabase/caselaw-lock.sql in the SQL editor.
 *   2. npx supabase functions deploy caselaw-key --project-ref <project-ref>   (JWT verification stays ON)
 *   3. The same random 64-hex-character key in two places, never committed:
 *        npx supabase secrets set CASELAW_KEY=<key> --project-ref <project-ref>
 *        gh secret set CASELAW_KEY   (GitHub Actions: the deploy locks the texts with it)
 *   Without CASELAW_KEY on GitHub the site publishes texts unlocked and this function is never called.
 *
 * Request:  POST { ids: ["shc-335259", …] } (at most 25)   Response: { keys: { id: base64 key } }
 *           401 not signed in · 429 daily limit reached · 503 not set up
 */
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

const ID = /^(sc|shc|lhc|ihc|phc|pcl)-[a-z0-9-]{1,40}$/;
const MAX_IDS = 25;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

function hexToBytes(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
}

let hmac: CryptoKey | null = null;
async function keyFor(id: string, master: string): Promise<string> {
  if (!hmac) hmac = await crypto.subtle.importKey('raw', hexToBytes(master), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const raw = new Uint8Array(await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(`caselaw:v1:${id}`)));
  return btoa(String.fromCharCode(...raw));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const master = (Deno.env.get('CASELAW_KEY') ?? '').trim();
  if (!/^[0-9a-f]{64}$/i.test(master)) return json(503, { error: 'not_set_up' });

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who, error: authError } = await admin.auth.getUser(token);
  if (authError || !who.user) return json(401, { error: 'signed_out' });

  const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === 'string' && ID.test(x)))] : [];
  if (ids.length === 0 || ids.length > MAX_IDS) return json(400, { error: 'ids' });

  const { data: take, error } = await admin.rpc('caselaw_take', { p_user: who.user.id, p_n: ids.length });
  if (error) return json(503, { error: 'not_set_up' });
  if (!(take as { ok?: boolean } | null)?.ok) return json(429, { error: 'limit', ...(take as object) });

  const keys: Record<string, string> = {};
  for (const id of ids) keys[id] = await keyFor(id, master);
  return json(200, { keys });
});
