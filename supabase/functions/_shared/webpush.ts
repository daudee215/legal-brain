/**
 * Web Push sending with nothing but WebCrypto and fetch, so the same code runs in a Supabase Edge Function (Deno)
 * and in the unit tests (Node). Two standards:
 *  - RFC 8291 message encryption (aes128gcm, RFC 8188): only the browser that subscribed can read the message;
 *  - RFC 8292 VAPID: the push service knows the message comes from us.
 * tests/unit/webpush.test.ts checks the encryption against the worked example in RFC 8291 byte for byte.
 */

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(text: string): Uint8Array {
  const clean = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A plain ArrayBuffer copy: WebCrypto's typings want ArrayBuffer, not any ArrayBufferLike. */
const buf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await subtle.importKey('raw', buf(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', k, buf(data)));
}

/** HKDF (RFC 5869) for outputs of at most 32 bytes: one expand block. */
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const prk = await hmac(salt, ikm);
  return (await hmac(prk, concat(info, new Uint8Array([1])))).slice(0, length);
}

/** An uncompressed P-256 point (65 bytes) as the x and y of a JWK. */
function jwkXY(publicRaw: Uint8Array): { x: string; y: string } {
  if (publicRaw.length !== 65 || publicRaw[0] !== 4) throw new Error('not an uncompressed P-256 public key');
  return { x: b64url(publicRaw.slice(1, 33)), y: b64url(publicRaw.slice(33, 65)) };
}

export interface EcdhKeys {
  publicRaw: Uint8Array;
  privateKey: CryptoKey;
}

/** A P-256 key from its private scalar `d` and its public point (both base64url), for ECDH or ECDSA. */
export async function importP256(d: string, publicKey: string, use: 'ECDH' | 'ECDSA'): Promise<EcdhKeys> {
  const publicRaw = fromB64url(publicKey);
  const jwk: JsonWebKey = { kty: 'EC', crv: 'P-256', d, ...jwkXY(publicRaw), ext: true };
  const privateKey = await subtle.importKey('jwk', jwk, { name: use, namedCurve: 'P-256' }, false, use === 'ECDH' ? ['deriveBits'] : ['sign']);
  return { publicRaw, privateKey };
}

async function freshEcdh(): Promise<EcdhKeys> {
  const pair = (await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  return { publicRaw: new Uint8Array(await subtle.exportKey('raw', pair.publicKey)), privateKey: pair.privateKey };
}

/**
 * Encrypt one push message for one subscription (RFC 8291). `uaPublic` and `authSecret` are the subscription's
 * `p256dh` and `auth` keys. The sender key pair and salt are random unless given (the tests give the RFC's).
 */
export async function encryptPush(
  plaintext: Uint8Array,
  uaPublic: Uint8Array,
  authSecret: Uint8Array,
  opts: { sender?: EcdhKeys; salt?: Uint8Array } = {},
): Promise<Uint8Array> {
  const sender = opts.sender ?? (await freshEcdh());
  const salt = opts.salt ?? globalThis.crypto.getRandomValues(new Uint8Array(16));
  const uaKey = await subtle.importKey('raw', buf(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: uaKey }, sender.privateKey, 256));

  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, sender.publicRaw);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const key = await subtle.importKey('raw', buf(cek), { name: 'AES-GCM' }, false, ['encrypt']);
  const record = concat(plaintext, new Uint8Array([2])); // one record: the last-record delimiter, no padding
  const cipher = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: buf(nonce) }, key, buf(record)));

  const header = new Uint8Array(16 + 4 + 1);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = sender.publicRaw.length;
  return concat(header, sender.publicRaw, cipher);
}

/** The VAPID `Authorization` header (RFC 8292) for a push service origin, valid for 12 hours. */
export async function vapidAuth(endpoint: string, subject: string, vapid: EcdhKeys, now = Date.now()): Promise<string> {
  const head = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64url(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const unsigned = `${head}.${claims}`;
  // WebCrypto's ECDSA signature is already the raw r || s form JWT wants.
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, vapid.privateKey, buf(enc.encode(unsigned))));
  return `vapid t=${unsigned}.${b64url(sig)}, k=${b64url(vapid.publicRaw)}`;
}

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * Send one message. Returns the push service's HTTP status (201 sent; 404 or 410: the subscription is gone), or 0 when
 * it gave no answer within 15 seconds. Throws only when the message cannot be made, e.g. from a bad subscription key.
 */
export async function sendPush(
  sub: Subscription,
  payload: string,
  vapid: { keys: EcdhKeys; subject: string },
  opts: { ttl?: number; urgency?: 'normal' | 'high'; fetchImpl?: typeof fetch } = {},
): Promise<number> {
  const body = await encryptPush(enc.encode(payload), fromB64url(sub.p256dh), fromB64url(sub.auth));
  const headers = {
    Authorization: await vapidAuth(sub.endpoint, vapid.subject, vapid.keys),
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(opts.ttl ?? 6 * 3600),
    Urgency: opts.urgency ?? 'high',
  };
  try {
    return (await (opts.fetchImpl ?? fetch)(sub.endpoint, { method: 'POST', headers, body: buf(body), signal: AbortSignal.timeout(15_000) })).status;
  } catch {
    return 0;
  }
}
