/**
 * Off-site backup: copies every chamber's data and files out of Supabase, encrypted, so that losing the
 * Supabase project (deleted, paused, corrupted, hacked) never means losing a lawyer's practice.
 * The nightly restore points in supabase/safety.sql live inside the same database; this is the copy that doesn't.
 *
 *   SUPABASE_URL=… BACKUP_TOKEN=… BACKUP_PASSPHRASE=… node scripts/backup/offsite-backup.mjs <out-dir> [<last-backup-dir>]
 *   (BACKUP_TOKEN goes through the read-only backup-read Edge Function; SUPABASE_SERVICE_ROLE_KEY also works.)
 *
 * With the last backup at hand, a stored file that has not changed is taken from it instead of being downloaded again:
 * Supabase's monthly traffic allowance is shared with the app. Every backup still holds every file.
 *
 * Writes <out-dir>/data.wpb (all tables) and <out-dir>/files/<n>.wpb (each stored file), all sealed by crypto.mjs.
 * Prints only counts and sizes, never names or contents: the GitHub Actions log of a public repo is public.
 * Run by .github/workflows/offsite-backup.yml. Restore with scripts/backup/open-backup.mjs (docs/backups.md).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkPassphrase, open, seal } from './crypto.mjs';

const OPTIONAL = { optional: true };

/** Tables copied, with the column to page them in a stable order. Restore points are left out on purpose:
 *  they are older copies of chamber_data / chamber_billing and would multiply the size for nothing. */
export const TABLES = [
  ['chambers', 'id'],
  ['members', 'chamber_id,user_id'],
  ['invites', 'code'],
  ['chamber_data', 'chamber_id'],
  ['chamber_billing', 'chamber_id'],
  ['chamber_activity', 'id'],
  ['status_links', 'token'],
  ['user_private', 'user_id'],
  // Cases and notes a person keeps private from the chamber (supabase/personal.sql).
  ['user_private_data', 'user_id,chamber_id'],
  // Business records: who paid, the operator's prices and pay-to accounts, admins, bought AI credits,
  // referrals, shared templates, library submissions and feedback. Optional until supabase/backup-grants.sql has been
  // re-run and backup-read redeployed with them; until then they are skipped with a log line.
  ['payments', 'id', OPTIONAL],
  ['referral_codes', 'chamber_id', OPTIONAL],
  ['referral_credits', 'id', OPTIONAL],
  ['billing_settings', 'id', OPTIONAL],
  ['app_admins', 'user_id', OPTIONAL],
  ['ai_credits', 'user_id', OPTIONAL],
  ['shared_templates', 'id', OPTIONAL],
  ['library_submissions', 'id', OPTIONAL],
  ['feedback', 'id', OPTIONAL],
];
export const BUCKET = 'chamber-files';
const PAGE = 500;

/** An optional table the backup may not read yet (grant or allow-list not updated) is skipped, not fatal. */
export function isNotReachable(status, body) {
  return status === 401 || status === 403 || /permission denied/i.test(body ?? '');
}

/** A missing table (a SQL file not yet run) is skipped, not fatal: back up whatever exists. */
export function isMissingTable(status, body) {
  return status === 404 || /relation .* does not exist|Could not find the table/i.test(body ?? '');
}

/** Storage list entries with no id are folders; everything else is a file. */
export function splitListing(prefix, entries) {
  const files = [];
  const folders = [];
  for (const e of entries ?? []) {
    const path = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.id == null) folders.push(path);
    else {
      const stamp = e.metadata?.eTag && e.updated_at ? `${e.updated_at} ${e.metadata.eTag}` : undefined; // changes when the file does
      files.push({ path, size: Number(e.metadata?.size ?? 0), type: e.metadata?.mimetype ?? 'application/octet-stream', stamp });
    }
  }
  return { files, folders };
}

/**
 * How the backup reaches Supabase. With BACKUP_TOKEN it goes through the read-only backup-read Edge Function
 * (supabase/functions/backup-read), so GitHub never holds the service role key. A service role key, if set,
 * is used directly (for a one-off run on the operator's own machine).
 */
export function transport(url, svc, token, doFetch = fetch) {
  if (svc) {
    const headers = { apikey: svc, Authorization: `Bearer ${svc}` };
    return (path, init = {}) => doFetch(`${url}${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  }
  if (token) {
    return (path, init = {}) => doFetch(`${url}/functions/v1/backup-read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-backup-token': token },
      body: JSON.stringify({ method: init.method ?? 'GET', path, range: init.headers?.Range, body: init.body }),
    });
  }
  throw new Error('set BACKUP_TOKEN (or SUPABASE_SERVICE_ROLE_KEY)');
}

function env(name) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

/** The stored files of the last backup by path, or none when there is no last backup or it cannot be opened. */
function lastFiles(dir, pass) {
  if (!dir || !existsSync(join(dir, 'data.wpb'))) return new Map();
  try {
    const doc = JSON.parse(open(readFileSync(join(dir, 'data.wpb')), pass).toString('utf8'));
    return new Map((doc.files ?? []).filter((f) => f.stored && f.stamp).map((f) => [f.path, f]));
  } catch {
    console.log('the last backup could not be opened: every file is downloaded');
    return new Map();
  }
}

/**
 * Write the backup to `out`. A failure while reading a table stops it. A document that can't be copied, or a folder
 * that can't be listed, is written down in the backup instead, so the records are never lost over it;
 * check-backup.mjs then fails the run.
 * @param {string} out
 * @param {{ send: (path: string, init?: RequestInit) => Promise<Response>, pass: string, maxBytes?: number, last?: string, wait?: (ms: number) => Promise<unknown> }} options
 *   last: the folder of the last backup, if there is one
 */
export async function backUp(out, { send, pass, maxBytes = 3000 * 1024 * 1024, last, wait = (ms) => new Promise((ok) => setTimeout(ok, ms)) }) {
  checkPassphrase(pass);

  async function call(path, init = {}, tries = 3) {
    for (let i = 1; ; i++) {
      try {
        const r = await send(path, init);
        if ((r.status >= 500 || r.status === 429) && i < tries) throw new Error(`HTTP ${r.status}`);
        return r;
      } catch (e) {
        if (i >= tries) throw e;
        await wait(2000 * i);
      }
    }
  }

  mkdirSync(join(out, 'files'), { recursive: true });
  const tables = {};
  tableLoop: for (const [name, order, opts] of TABLES) {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const r = await call(`/rest/v1/${name}?select=*&order=${order}`, { headers: { Range: `${from}-${from + PAGE - 1}`, 'Range-Unit': 'items' } });
      const text = await r.text();
      if (!r.ok) {
        if (isMissingTable(r.status, text)) {
          console.log(`${name}: not in this database yet, skipped`);
          continue tableLoop; // left out of the backup, so a restore never takes it for an empty table
        }
        if (opts?.optional && isNotReachable(r.status, text)) {
          console.log(`${name}: not readable by the backup yet (see docs/backups.md), skipped`);
          continue tableLoop;
        }
        throw new Error(`${name}: HTTP ${r.status}`);
      }
      let page;
      try {
        page = JSON.parse(text);
      } catch {
        throw new Error(`${name}: the answer was not JSON`); // JSON.parse would print a piece of it in the public log
      }
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    tables[name] = rows;
    console.log(`${name}: ${rows.length} rows`);
  }

  /** One folder of the bucket. Throws when it can't be listed. */
  async function list(prefix) {
    const found = { files: [], folders: [] };
    for (let offset = 0; ; offset += 1000) {
      const r = await call(`/storage/v1/object/list/${BUCKET}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
      });
      if (!r.ok) {
        if (!prefix && /bucket not found/i.test(await r.text())) return found; // storage.sql not run yet
        throw new Error(`storage list: HTTP ${r.status}`);
      }
      const entries = await r.json().catch(() => { throw new Error('storage list: the answer broke off'); }); // its own message could quote a file name
      const { files, folders } = splitListing(prefix, entries);
      found.files.push(...files);
      found.folders.push(...folders);
      if (entries.length < 1000) return found;
    }
  }

  // Walk the bucket folder by folder (Storage lists one level at a time).
  const files = [];
  const queue = [''];
  let unlisted = 0;
  while (queue.length) {
    try {
      const found = await list(queue.shift());
      files.push(...found.files);
      queue.push(...found.folders);
    } catch (e) {
      unlisted++;
      console.log(e.message);
    }
  }

  const before = lastFiles(last, pass);
  const manifest = [];
  let bytes = 0;
  let skipped = 0;
  let unchanged = 0;

  /** The sealed copy in the last backup, when this very file is in it and still opens. */
  function sealedBefore(f) {
    const b = before.get(f.path);
    if (!b || b.stamp !== f.stamp || b.size !== f.size) return null;
    const path = join(last, b.stored);
    try {
      return open(readFileSync(path), pass).length === f.size ? path : null;
    } catch {
      return null;
    }
  }

  /** The file's bytes, 'gone' when it was deleted after the listing, or the reason it can't be copied. */
  async function download(f) {
    try {
      // When storage is down, trying every file three times would use up the time the run has.
      const r = await call(`/storage/v1/object/${BUCKET}/${f.path.split('/').map(encodeURIComponent).join('/')}`, {}, skipped < 10 ? 3 : 1);
      if (r.ok) return { buf: Buffer.from(await r.arrayBuffer()) };
      if ((r.status === 400 || r.status === 404) && !(await list(f.path.split('/').slice(0, -1).join('/'))).files.some((x) => x.path === f.path)) return { gone: true };
      return { reason: `HTTP ${r.status}` };
    } catch {
      return { reason: 'the connection broke' };
    }
  }

  for (const [i, f] of files.entries()) {
    const stored = `files/${i}.wpb`;
    if (bytes + f.size > maxBytes) {
      skipped++;
      manifest.push({ ...f, stored: null, reason: 'over the size cap (BACKUP_MAX_FILE_MB)' });
      continue;
    }
    const same = sealedBefore(f);
    if (same) {
      copyFileSync(same, join(out, stored));
      bytes += f.size;
      unchanged++;
      manifest.push({ ...f, stored });
      continue;
    }
    const { buf, gone, reason } = await download(f);
    if (gone) continue;
    if (!buf) {
      skipped++;
      manifest.push({ ...f, stored: null, reason });
      continue;
    }
    writeFileSync(join(out, stored), seal(buf, pass));
    bytes += buf.length;
    manifest.push({ ...f, stored });
  }

  const doc = { format: 'wakeel-pro-backup', version: 1, takenAt: new Date().toISOString(), tables, files: manifest, unlisted };
  writeFileSync(join(out, 'data.wpb'), seal(Buffer.from(JSON.stringify(doc)), pass));
  // Skipped files don't stop the export: the records are saved first, then check-backup.mjs fails the run.
  console.log(`files: ${manifest.length - skipped} saved (${(bytes / 1024 / 1024).toFixed(1)} MB, ${unchanged} unchanged since the last backup), ${skipped} skipped`);
}

if (process.argv[1]?.endsWith('offsite-backup.mjs')) {
  const [out, last] = process.argv.slice(2);
  if (!out) {
    console.error('usage: node scripts/backup/offsite-backup.mjs <out-dir> [<last-backup-dir>]');
    process.exit(2);
  }
  const main = async () =>
    backUp(out, {
      send: transport(env('SUPABASE_URL').replace(/\/$/, ''), process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.BACKUP_TOKEN),
      pass: env('BACKUP_PASSPHRASE'),
      maxBytes: Number(process.env.BACKUP_MAX_FILE_MB ?? 3000) * 1024 * 1024,
      last,
    });
  main().catch((e) => {
    console.error(`backup failed: ${e.message}`);
    process.exit(1);
  });
}
