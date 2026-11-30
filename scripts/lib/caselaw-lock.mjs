/**
 * Locking judgment texts on the published site (see scripts/lock-caselaw.mjs and docs in supabase/caselaw-lock.sql).
 *
 * Each judgment file gets its own AES-256-GCM key: HMAC-SHA256(master key, "caselaw:v1:" + judgment id).
 * The master key lives only in the GitHub secret CASELAW_KEY (used at build time) and the Edge Function secret
 * of the same name (which hands out one judgment's key at a time to signed-in lawyers, within a daily limit).
 * The same derivation is in src/lib/caselawLock.ts (browser) and supabase/functions/caselaw-key/index.ts.
 */
const enc = new TextEncoder();

export const LOCK_VERSION = 1;

export function hexToBytes(hex) {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('CASELAW_KEY must be 64 hex characters (32 bytes)');
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

export const b64 = (bytes) => Buffer.from(bytes).toString('base64');
export const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

/** The 32-byte key for one judgment. */
export async function judgmentKey(masterHex, id) {
  const k = await crypto.subtle.importKey('raw', hexToBytes(masterHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`caselaw:v1:${id}`)));
}

/** { lock: 1, iv, ct } for a judgment's JSON text. A fresh random IV every time. */
export async function lockJson(rawKey, text) {
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
  return { lock: LOCK_VERSION, iv: b64(iv), ct: b64(ct) };
}

export async function unlockJson(rawKey, locked) {
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(locked.iv) }, key, unb64(locked.ct));
  return new TextDecoder().decode(pt);
}
