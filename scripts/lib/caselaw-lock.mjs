/**
 * Locking judgment texts on the published site (see scripts/lock-caselaw.mjs and docs in supabase/caselaw-lock.sql).
 *
 * Each judgment file gets its own AES-256-GCM key: HMAC-SHA256(master key, "caselaw:v1:" + judgment id).
 * The master key lives only in the GitHub secret CASELAW_KEY (used at build time) and the Edge Function secret
 * of the same name (which hands out one judgment's key at a time to signed-in lawyers, within a daily limit).
 * The same derivation is in src/lib/caselawLock.ts (browser) and supabase/functions/caselaw-key/index.ts.
 */
import { gunzipSync, gzipSync } from 'node:zlib';

const enc = new TextEncoder();

/** 1: AES-GCM over the JSON text. 2: the JSON is gzipped first, so a locked file is about a third of the size. */
export const LOCK_VERSION = 2;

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

/** { lock: 2, iv, ct } for a judgment's JSON text, gzipped then encrypted. A fresh random IV every time. */
export async function lockJson(rawKey, text, version = LOCK_VERSION) {
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = version === 2 ? gzipSync(enc.encode(text), { level: 9 }) : enc.encode(text);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { lock: version, iv: b64(iv), ct: b64(ct) };
}

export async function unlockJson(rawKey, locked) {
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(locked.iv) }, key, unb64(locked.ct)));
  return new TextDecoder().decode(locked.lock === 2 ? gunzipSync(pt) : pt);
}
