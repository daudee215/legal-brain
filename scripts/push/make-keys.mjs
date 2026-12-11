#!/usr/bin/env node
/**
 * Make the secrets for push reminders, once: a VAPID key pair and the scheduler token.
 *   node scripts/push/make-keys.mjs <file outside the repo>
 * Writes {VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_CRON_TOKEN} to that file and prints only the public key,
 * which goes into src/lib/pushConfig.ts (it is public by design). Never commit the file.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const out = process.argv[2];
if (!out) throw new Error('usage: node scripts/push/make-keys.mjs <file outside the repo>');
if (resolve(out).startsWith(resolve('.'))) throw new Error('put the key file outside the repository');
if (existsSync(out)) throw new Error(`${out} already exists: keys are made once (new keys would switch off every phone)`);

const b64url = (u) => Buffer.from(u).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
const keys = { VAPID_PUBLIC_KEY: b64url(pub), VAPID_PRIVATE_KEY: jwk.d, PUSH_CRON_TOKEN: b64url(crypto.getRandomValues(new Uint8Array(32))) };
writeFileSync(out, JSON.stringify(keys, null, 2), { mode: 0o600 });
console.log(`Saved to ${out}. Public key (for src/lib/pushConfig.ts):\n${keys.VAPID_PUBLIC_KEY}`);
