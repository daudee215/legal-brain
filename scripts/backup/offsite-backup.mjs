/**
 * Off-site backup: copies every chamber's data and files out of Supabase, encrypted, so that losing the
 * Supabase project (deleted, paused, corrupted, hacked) never means losing a lawyer's practice.
 * The nightly restore points in supabase/safety.sql live inside the same database; this is the copy that doesn't.
 *
 *   SUPABASE_URL=… BACKUP_TOKEN=… BACKUP_PASSPHRASE=… node scripts/backup/offsite-backup.mjs <out-dir>
 *   (BACKUP_TOKEN goes through the read-only backup-read Edge Function; SUPABASE_SERVICE_ROLE_KEY also works.)
 *
 * Writes <out-dir>/data.wpb (all tables) and <out-dir>/files/<n>.wpb (each stored file), all sealed by crypto.mjs.
 * Prints only counts and sizes, never names or contents: the GitHub Actions log of a public repo is public.
 * Run by .github/workflows/offsite-backup.yml. Restore with scripts/backup/open-backup.mjs (docs/backups.md).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkPassphrase, seal } from './crypto.mjs';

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
  // shared templates, library submissions and feedback. Optional until supabase/backup-grants.sql has been
  // re-run and backup-read redeployed with them; until then they are skipped with a log line.
  ['payments', 'id', OPTIONAL],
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
    else files.push({ path, size: Number(e.metadata?.size ?? 0), type: e.metadata?.mimetype ?? 'application/octet-stream' });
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

async function main(out) {
  const url = env('SUPABASE_URL').replace(/\/$/, '');
  const pass = env('BACKUP_PASSPHRASE');
  checkPassphrase(pass);
  const maxBytes = Number(process.env.BACKUP_MAX_FILE_MB ?? 3000) * 1024 * 1024;
  const send = transport(url, process.env.SUPABASE_SERVICE_ROLE_KEY, process.env.BACKUP_TOKEN);

  async function call(path, init = {}, tries = 3) {
    for (let i = 1; ; i++) {
      try {
        const r = await send(path, init);
        if (r.status >= 500 && i < tries) throw new Error(`HTTP ${r.status}`);
        return r;
      } catch (e) {
        if (i >= tries) throw e;
        await new Promise((ok) => setTimeout(ok, 2000 * i));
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
      const page = JSON.parse(text);
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    tables[name] = rows;
    console.log(`${name}: ${rows.length} rows`);
  }

  // Walk the bucket folder by folder (Storage lists one level at a time).
  const files = [];
  const queue = [''];
  while (queue.length) {
    const prefix = queue.shift();
    for (let offset = 0; ; offset += 1000) {
      const r = await call(`/storage/v1/object/list/${BUCKET}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
      });
      if (!r.ok) {
        if (r.status === 400 || r.status === 404) break; // no bucket yet
        throw new Error(`storage list: HTTP ${r.status}`);
      }
      const entries = await r.json();
      const { files: f, folders } = splitListing(prefix, entries);
      files.push(...f);
      queue.push(...folders);
      if (entries.length < 1000) break;
    }
  }

  const manifest = [];
  let bytes = 0;
  let skipped = 0;
  for (const [i, f] of files.entries()) {
    if (bytes + f.size > maxBytes) {
      skipped++;
      manifest.push({ ...f, stored: null, reason: 'over the size cap' });
      continue;
    }
    const r = await call(`/storage/v1/object/${BUCKET}/${f.path.split('/').map(encodeURIComponent).join('/')}`);
    if (!r.ok) {
      skipped++;
      manifest.push({ ...f, stored: null, reason: `HTTP ${r.status}` });
      continue;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    const stored = `files/${i}.wpb`;
    writeFileSync(join(out, stored), seal(buf, pass));
    bytes += buf.length;
    manifest.push({ ...f, stored });
  }

  const doc = { format: 'wakeel-pro-backup', version: 1, takenAt: new Date().toISOString(), tables, files: manifest };
  writeFileSync(join(out, 'data.wpb'), seal(Buffer.from(JSON.stringify(doc)), pass));
  // A skipped file is reported, not fatal: the data itself is what matters most.
  console.log(`files: ${manifest.length - skipped} saved (${(bytes / 1024 / 1024).toFixed(1)} MB), ${skipped} skipped`);
}

if (process.argv[1]?.endsWith('offsite-backup.mjs')) {
  const out = process.argv[2];
  if (!out) {
    console.error('usage: node scripts/backup/offsite-backup.mjs <out-dir>');
    process.exit(2);
  }
  main(out).catch((e) => {
    console.error(`backup failed: ${e.message}`);
    process.exit(1);
  });
}
