/**
 * Which upstream paths the backup token may read. Kept apart from index.ts so the unit tests can check it.
 * Keep TABLES in step with TABLES and BUCKET in scripts/backup/offsite-backup.mjs.
 */
const TABLES = [
  'chambers', 'members', 'invites', 'chamber_data', 'chamber_billing', 'chamber_activity', 'status_links', 'user_private',
  'user_private_data', 'payments', 'referral_codes', 'referral_credits', 'billing_settings', 'app_admins', 'ai_credits',
  'shared_templates', 'library_submissions', 'feedback',
].join('|');
const ALLOWED: Array<[string, RegExp]> = [
  ['GET', new RegExp(`^/rest/v1/(?:${TABLES})\\?select=\\*&order=[a-z_,]+$`)],
  ['POST', /^\/storage\/v1\/object\/list\/chamber-files$/],
  ['GET', /^\/storage\/v1\/object\/chamber-files\/[A-Za-z0-9_.\-/%!'()*~]+$/],
];

/** Decode up to three times, so a path hidden under %252e%252e is seen too. */
function decoded(path: string): string | null {
  let p = path;
  for (let i = 0; i < 3; i++) {
    let next: string;
    try {
      next = decodeURIComponent(p);
    } catch {
      return null;
    }
    if (next === p) return p;
    p = next;
  }
  return null;
}

/**
 * True when the backup may read this path. Besides the list above, the path must not step out of its folder in any
 * spelling: no ".." or "." part (also when written as %2e), no backslash, and nothing a URL parser would rewrite.
 */
export function allowedPath(method: string, path: string): boolean {
  if (!ALLOWED.some(([m, re]) => m === method && re.test(path))) return false;
  const plain = decoded(path);
  if (plain === null) return false;
  if (/(^|\/)\.{1,2}(\/|$)|\\|[?#]/.test(plain.split('?')[0])) return false;
  if (path.startsWith('/storage/')) {
    if (new URL(path, 'https://x.invalid').pathname !== path) return false;
    if (/%2f|%5c/i.test(path)) return false;
  }
  return true;
}
