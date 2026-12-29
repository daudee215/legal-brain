/**
 * Wakeel Pro AI assistant: Supabase Edge Function (Deno). The logic lives in ./core.ts (unit-tested); this file only
 * connects it to the environment, Supabase and the Anthropic Messages API.
 *
 * ── SETUP (operator) ─────────────────────────────────────────────────────────────────────────────────────────────
 *  1. The credits tables must exist: supabase/ai.sql, already run on the live project. Never run it again there: later
 *     files replaced parts of it. A new project gets it as part of the order in docs/backups.md.
 *  2. Install the Supabase CLI and log in:      npx supabase login
 *  3. Deploy this function from the repo root:   npx supabase functions deploy assistant --project-ref <project-ref>
 *     (JWT verification stays ON: only signed-in users can call it.)
 *  4. Set the secrets (never commit them, never put them in the website's .env):
 *        npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-... --project-ref <project-ref>
 *     Optional:
 *        npx supabase secrets set ASSISTANT_MODEL=claude-haiku-5-5   (default; any current Claude model id)
 *        npx supabase secrets set ASSISTANT_EFFORT=low               (low | medium | high; default low = cheapest)
 *     SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions automatically.
 *  5. Open /app/assistant/ signed in: the "AI is being set up" notice is replaced by the question box.
 *  To switch the assistant off again: npx supabase secrets unset ANTHROPIC_API_KEY (the app goes back to "being set up").
 *
 * Privacy: the question and the library passages are sent to Anthropic to write the answer. Nothing about the
 * person's cases or clients is sent unless they type it in the question. Chats are not stored on the server;
 * only token and credit counts are (supabase/ai.sql). Short impersonal questions may share a cached answer.
 */
import Anthropic from 'npm:@anthropic-ai/sdk@1.14.0';
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { handle, type ModelRequest, type ModelResult } from './core.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
  auth: { persistSession: false, autoRefreshToken: false },
});

let anthropic: Anthropic | null = null;
function claude(): Anthropic {
  if (!anthropic) anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), timeout: 60_000, maxRetries: 1 });
  return anthropic;
}

async function callModel(r: ModelRequest): Promise<ModelResult> {
  const res = await claude().messages.create({
    model: r.model,
    max_tokens: r.maxTokens,
    // The fixed instructions are cached (identical bytes on every request).
    system: [{ type: 'text', text: r.system, cache_control: { type: 'ephemeral' } }],
    output_config: { effort: r.effort as 'low' | 'medium' | 'high' },
    messages: [{ role: 'user', content: r.user }],
  });
  let text = '';
  for (const block of res.content) if (block.type === 'text') text += block.text;
  const u = res.usage;
  const inputTokens = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  return { text, stopReason: res.stop_reason ?? '', inputTokens, outputTokens: u.output_tokens };
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve((req) =>
  handle(req, {
    env: (name) => Deno.env.get(name),
    userFromToken: async (token) => {
      const { data, error } = await admin.auth.getUser(token);
      return error || !data.user ? null : { id: data.user.id };
    },
    rpc: async (fn, args) => {
      const { data, error } = await admin.rpc(fn, args);
      return { data, error: error ? { message: error.message } : null };
    },
    callModel,
    sha256,
  }),
);
