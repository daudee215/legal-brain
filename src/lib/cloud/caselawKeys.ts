/**
 * Keys for locked judgment texts, one judgment at a time, from the caselaw-key Edge Function (signed-in lawyers only,
 * within a daily limit: supabase/caselaw-lock.sql). A key opens only its own judgment, so keys already given are kept
 * on this device and reopening a judgment (also offline) costs nothing.
 */
import { JudgmentLockedError } from '../caselawLock';
import { reportError } from '../errorReport';
import { cloudEnabled, supabase, supabaseKey, supabaseUrl } from './client';
import { e2eCloud } from './e2eCloud';

const STORE = 'lb.caselawKeys';
const MAX_KEPT = 2000;

type Kept = Record<string, string>;
function readKept(): Kept {
  try {
    const v = JSON.parse(window.localStorage.getItem(STORE) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Kept) : {};
  } catch {
    return {};
  }
}
function keep(id: string, key: string) {
  try {
    const kept = readKept();
    delete kept[id];
    kept[id] = key;
    const ids = Object.keys(kept);
    for (const old of ids.slice(0, Math.max(0, ids.length - MAX_KEPT))) delete kept[old];
    window.localStorage.setItem(STORE, JSON.stringify(kept));
  } catch {
    /* storage full or blocked: the key is simply asked for again next time */
  }
}

/** Forget every kept key (signing out). */
export function forgetCaselawKeys() {
  try {
    window.localStorage.removeItem(STORE);
  } catch {
    /* nothing kept */
  }
}

async function session(): Promise<{ token: string; url: string } | null> {
  const fake = e2eCloud();
  if (fake) return { token: 'e2e', url: `${window.location.origin}/__e2e/functions/v1/caselaw-key` };
  if (!cloudEnabled) return null;
  const { data } = await supabase().auth.getSession();
  return data.session ? { token: data.session.access_token, url: `${supabaseUrl}/functions/v1/caselaw-key` } : null;
}

/** The server will not give the key, which is likely true of the whole court: tell the operator which court, not which judgment. */
function notReady(id: string, status: number) {
  void reportError(new Error(`Judgment key refused: HTTP ${status}, ${id.split('-')[0]}`));
  return new JudgmentLockedError('not_ready');
}

/** The key (base64) for one judgment. Throws JudgmentLockedError with the reason when it cannot be had. */
export async function caselawKey(id: string): Promise<string> {
  const kept = readKept()[id];
  if (kept) return kept;
  const s = await session().catch(() => null);
  if (!s) throw new JudgmentLockedError('signed_out');
  let r: Response;
  try {
    r = await fetch(s.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${s.token}`, apikey: supabaseKey, 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [id] }),
    });
  } catch {
    throw new JudgmentLockedError('offline');
  }
  if (r.status === 401) throw new JudgmentLockedError('signed_out');
  if (r.status === 429) throw new JudgmentLockedError('limit');
  if (!r.ok) throw notReady(id, r.status);
  const body = (await r.json().catch(() => null)) as { keys?: Record<string, string> } | null;
  const key = body?.keys?.[id];
  if (!key) throw notReady(id, r.status);
  keep(id, key);
  return key;
}
