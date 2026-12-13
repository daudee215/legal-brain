/**
 * Unlocking a judgment text in the browser. The published file is { lock: 1, iv, ct } (scripts/lock-caselaw.mjs);
 * its key comes from the caselaw-key Edge Function for a signed-in lawyer (src/lib/cloud/caselawKeys.ts).
 */
export interface LockedFile {
  lock: number;
  iv: string;
  ct: string;
}

export function isLocked(x: unknown): x is LockedFile {
  const o = x as Partial<LockedFile> | null;
  return !!o && typeof o === 'object' && (o.lock === 1 || o.lock === 2) && typeof o.iv === 'string' && typeof o.ct === 'string';
}

const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Version 2 files are gzipped before they are encrypted (about a third of the size on the site). */
async function gunzip(bytes: ArrayBuffer): Promise<string> {
  const stream = new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** Decrypt a locked file with its 32-byte key (base64). Throws when the key is wrong or the file was changed. */
export async function unlockText(locked: LockedFile, keyB64: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', unb64(keyB64), 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(locked.iv) }, key, unb64(locked.ct));
  return locked.lock === 2 ? gunzip(pt) : new TextDecoder().decode(pt);
}

export type LockReason = 'signed_out' | 'limit' | 'not_ready' | 'offline';

/** Why a judgment's text could not be opened. */
export class JudgmentLockedError extends Error {
  constructor(public reason: LockReason) {
    super(
      reason === 'signed_out'
        ? 'Sign in to read full judgments.'
        : reason === 'limit'
          ? 'You have opened the most judgments allowed for today. Please try again tomorrow.'
          : reason === 'offline'
            ? 'Connect to the internet once to open this judgment.'
            : 'Full judgments are being set up. Please try again later.',
    );
    this.name = 'JudgmentLockedError';
  }
}
