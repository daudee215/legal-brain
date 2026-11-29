/**
 * The real assistant backend: the signed-in user's token, the Edge Function URL on our Supabase project, and the
 * library passages. In the Playwright build's pretend chamber (e2eCloud.ts) the function URL is on this same site
 * instead, so tests answer it with page.route and nothing ever leaves the browser.
 */
import { loadJudgmentText, loadOfficialJudgments } from '../caselaw';
import { callFunction, type AssistantBackend } from '../assistant';
import { retrievePassages } from '../assistantRetrieval';
import { listStatutes } from '../repo';
import { semanticSearchIfReady } from '../semantic/client';
import { cloudEnabled, supabase, supabaseKey, supabaseUrl } from './client';
import { e2eCloud } from './e2eCloud';

async function session(): Promise<{ token: string; userId: string; url: string } | null> {
  const fake = e2eCloud();
  if (fake) return { token: 'e2e', userId: fake.userId, url: `${window.location.origin}/__e2e/functions/v1/assistant` };
  if (!cloudEnabled) return null;
  const { data } = await supabase().auth.getSession();
  const s = data.session;
  return s ? { token: s.access_token, userId: s.user.id, url: `${supabaseUrl}/functions/v1/assistant` } : null;
}

export const cloudAssistant: AssistantBackend = {
  async userId() {
    return (await session().catch(() => null))?.userId ?? null;
  },
  async status() {
    const s = await session().catch(() => null);
    return s ? callFunction(s.url, s.token, supabaseKey, { action: 'status' }) : { kind: 'signed_out' };
  },
  async ask(question, passages, cacheable) {
    const s = await session().catch(() => null);
    return s ? callFunction(s.url, s.token, supabaseKey, { action: 'ask', question, passages, cacheable }) : { kind: 'signed_out' };
  },
  async retrieve(question) {
    return retrievePassages(question, {
      loadIndex: loadOfficialJudgments,
      loadText: loadJudgmentText,
      statutes: await listStatutes(),
      // meaning-based ranking only when Smart search is already on this device: never a surprise download
      semantic: semanticSearchIfReady,
    });
  },
};
