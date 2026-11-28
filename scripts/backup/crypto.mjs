/**
 * Encryption for the off-site backups. The repo is public, so every byte that leaves Supabase is sealed
 * with AES-256-GCM under a key stretched from BACKUP_PASSPHRASE (scrypt), before it is written anywhere.
 *
 * File layout: "WPB1" | salt (16) | iv (12) | auth tag (16) | ciphertext (gzip of the plain bytes).
 * GCM's tag means a wrong passphrase or a tampered file fails loudly instead of giving garbage.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

const MAGIC = Buffer.from('WPB1');
// N = 2^15 → about 32 MB of memory and ~100 ms per file: slow for a guesser, fine for us.
const SCRYPT = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

/** A passphrase this short could be guessed offline by anyone who downloads the artifact. */
export function checkPassphrase(pass) {
  if (typeof pass !== 'string' || pass.length < 20) {
    throw new Error('BACKUP_PASSPHRASE must be at least 20 characters (use a long random one and keep it in your password manager).');
  }
}

function key(pass, salt) {
  return scryptSync(pass, salt, 32, SCRYPT);
}

/** Compress then encrypt. Returns the sealed bytes. */
export function seal(plain, pass) {
  checkPassphrase(pass);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(pass, salt), iv);
  const body = Buffer.concat([c.update(gzipSync(plain)), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}

/** Decrypt then decompress. Throws on a wrong passphrase or a damaged file. */
export function open(sealed, pass) {
  const b = Buffer.from(sealed);
  if (b.length < 48 || !b.subarray(0, 4).equals(MAGIC)) throw new Error('Not a Wakeel Pro backup file.');
  const salt = b.subarray(4, 20);
  const iv = b.subarray(20, 32);
  const tag = b.subarray(32, 48);
  const d = createDecipheriv('aes-256-gcm', key(pass, salt), iv);
  d.setAuthTag(tag);
  let plain;
  try {
    plain = Buffer.concat([d.update(b.subarray(48)), d.final()]);
  } catch {
    throw new Error('Wrong passphrase, or the backup file is damaged.');
  }
  return gunzipSync(plain);
}
