// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { b64url, encryptPush, fromB64url, importP256, sendPush, vapidAuth } from '../../supabase/functions/_shared/webpush';

// RFC 8291 section 5 and appendix A.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const ab = (u: Uint8Array) => u.slice().buffer as ArrayBuffer;

/** The browser's side of RFC 8291, written out independently, to read what encryptPush wrote. */
async function decrypt(body: Uint8Array, uaPrivate: CryptoKey, uaPublic: Uint8Array, auth: Uint8Array): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const asKey = await subtle.importKey('raw', ab(asPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: asKey }, uaPrivate, 256));
  const hk = async (s: Uint8Array, ikm: Uint8Array, info: string | Uint8Array, len: number) => {
    const base = await subtle.importKey('raw', ab(ikm), 'HKDF', false, ['deriveBits']);
    const i = typeof info === 'string' ? enc.encode(info) : info;
    return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: ab(s), info: ab(i) }, base, len * 8));
  };
  const keyInfo = new Uint8Array([...enc.encode('WebPush: info\0'), ...uaPublic, ...asPublic]);
  const ikm = await hk(auth, secret, keyInfo, 32);
  const cek = await hk(salt, ikm, 'Content-Encoding: aes128gcm\0', 16);
  const nonce = await hk(salt, ikm, 'Content-Encoding: nonce\0', 12);
  const key = await subtle.importKey('raw', ab(cek), 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: ab(nonce) }, key, ab(cipher)));
  expect(plain[plain.length - 1]).toBe(2);
  return new TextDecoder().decode(plain.slice(0, -1));
}

describe('Web Push encryption (RFC 8291)', () => {
  it('produces exactly the RFC 8291 example message', async () => {
    const sender = await importP256(RFC.asPrivate, RFC.asPublic, 'ECDH');
    const body = await encryptPush(enc.encode(RFC.plaintext), fromB64url(RFC.uaPublic), fromB64url(RFC.auth), { sender, salt: fromB64url(RFC.salt) });
    expect(b64url(body)).toBe(RFC.body);
  });

  it('the RFC example decrypts with the receiver key', async () => {
    const ua = await importP256(RFC.uaPrivate, RFC.uaPublic, 'ECDH');
    expect(await decrypt(fromB64url(RFC.body), ua.privateKey, ua.publicRaw, fromB64url(RFC.auth))).toBe(RFC.plaintext);
  });

  it('round-trips an Urdu message with random keys and salt', async () => {
    const pair = (await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const uaPublic = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
    const auth = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const msg = JSON.stringify({ title: 'کل: 3 پیشیاں', body: 'LHC ×2 · SHC' });
    const a = await encryptPush(enc.encode(msg), uaPublic, auth);
    const b = await encryptPush(enc.encode(msg), uaPublic, auth);
    expect(b64url(a)).not.toBe(b64url(b)); // fresh salt and sender key each time
    expect(await decrypt(a, pair.privateKey, uaPublic, auth)).toBe(msg);
  });

  it('base64url round-trips without padding', () => {
    const bytes = new Uint8Array([251, 255, 0, 1, 2]);
    expect(b64url(bytes)).toBe('-_8AAQI');
    expect([...fromB64url('-_8AAQI')]).toEqual([...bytes]);
  });
});

describe('VAPID (RFC 8292)', () => {
  async function vapidKeys() {
    const pair = (await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = await subtle.exportKey('jwk', pair.privateKey);
    const pub = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
    return { keys: await importP256(jwk.d!, b64url(pub), 'ECDSA'), verify: pair.publicKey };
  }

  it('signs a JWT for the push service origin that the public key verifies', async () => {
    const { keys, verify } = await vapidKeys();
    const now = Date.UTC(2026, 11, 11, 15, 0, 0);
    const header = await vapidAuth('https://fcm.googleapis.com/fcm/send/abc123', 'https://wakeelpropk.com', keys, now);
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
    expect(m).not.toBeNull();
    const [, h, c, s, k] = m!;
    expect(JSON.parse(new TextDecoder().decode(fromB64url(h)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(new TextDecoder().decode(fromB64url(c)))).toEqual({ aud: 'https://fcm.googleapis.com', exp: now / 1000 + 12 * 3600, sub: 'https://wakeelpropk.com' });
    expect(fromB64url(s).length).toBe(64);
    expect(k).toBe(b64url(keys.publicRaw));
    expect(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verify, ab(fromB64url(s)), ab(enc.encode(`${h}.${c}`)))).toBe(true);
  });

  it('posts an encrypted body with the push headers and returns the status', async () => {
    const { keys } = await vapidKeys();
    const pair = (await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
    const p256dh = b64url(new Uint8Array(await subtle.exportKey('raw', pair.publicKey)));
    const auth = b64url(globalThis.crypto.getRandomValues(new Uint8Array(16)));
    let seen: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(null, { status: 201 });
    }) as unknown as typeof fetch;
    const status = await sendPush({ endpoint: 'https://push.example.net/x', p256dh, auth }, '{"title":"t"}', { keys, subject: 'https://wakeelpropk.com' }, { fetchImpl: fake, ttl: 60 });
    expect(status).toBe(201);
    const h = seen!.init.headers as Record<string, string>;
    expect(h['Content-Encoding']).toBe('aes128gcm');
    expect(h.TTL).toBe('60');
    expect(h.Authorization).toMatch(/^vapid t=/);
    const body = new Uint8Array(seen!.init.body as ArrayBuffer);
    expect(await decrypt(body, pair.privateKey, fromB64url(p256dh), fromB64url(auth))).toBe('{"title":"t"}');
  });
});
