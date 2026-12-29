/**
 * Check a freshly made off-site backup can be opened and is whole, without writing anything unencrypted.
 *
 *   BACKUP_PASSPHRASE=… node scripts/backup/check-backup.mjs <backup-dir>
 *
 * Run by .github/workflows/offsite-backup.yml once the backup has been kept, so a backup that could not be restored,
 * or that misses a document, fails the run (and GitHub emails the owner) the same night, not on the day it is needed.
 * Prints only counts, never names or contents: the Actions log of a public repo is public.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { open } from './crypto.mjs';

/** Every chamber has exactly one data row and one billing row, and every member belongs to a chamber. */
export function problems(doc) {
  const out = [];
  if (doc?.format !== 'wakeel-pro-backup') return ['not a Wakeel Pro backup'];
  const t = doc.tables ?? {};
  for (const name of ['chambers', 'members', 'chamber_data', 'chamber_billing']) {
    if (!Array.isArray(t[name])) out.push(`${name} missing`);
  }
  if (out.length) return out;
  const ids = new Set(t.chambers.map((c) => c.id));
  const per = (rows) => new Set(rows.map((r) => r.chamber_id));
  const data = per(t.chamber_data);
  const bill = per(t.chamber_billing);
  if (data.size !== t.chamber_data.length) out.push('a chamber has two data rows');
  for (const id of ids) {
    if (!data.has(id)) out.push('a chamber has no data row');
    if (!bill.has(id)) out.push('a chamber has no billing row');
  }
  if (t.members.some((m) => !ids.has(m.chamber_id))) out.push('a member points at a missing chamber');
  if (t.chamber_data.some((r) => r.data == null || typeof r.data !== 'object')) out.push('a data row is empty');
  if (ids.size && !t.members.some((m) => m.role === 'senior')) out.push('no senior anywhere');
  return [...new Set(out)];
}

/** The documents this backup does not hold, as counts with a reason. */
export function fileProblems(doc) {
  const out = [];
  const files = doc.files ?? [];
  const missed = new Map();
  for (const f of files) if (!f.stored) missed.set(f.reason, (missed.get(f.reason) ?? 0) + 1);
  for (const [reason, n] of missed) out.push(`documents not copied: ${n} (${reason})`);
  if (doc.unlisted) out.push(`folders of documents that could not be listed: ${doc.unlisted}`);
  const named = new Set(JSON.stringify(doc.tables ?? {}).match(/"storagePath":"[^"]+"/g)).size;
  if (named && !files.length && !doc.unlisted) out.push(`no document was found in storage, but the records name some: ${named}`);
  return out;
}

if (process.argv[1]?.endsWith('check-backup.mjs')) {
  const [src] = process.argv.slice(2);
  const pass = process.env.BACKUP_PASSPHRASE;
  if (!src || !pass) {
    console.error('usage: BACKUP_PASSPHRASE=… node scripts/backup/check-backup.mjs <backup-dir>');
    process.exit(2);
  }
  try {
    const doc = JSON.parse(open(readFileSync(join(src, 'data.wpb')), pass).toString('utf8'));
    const found = [...problems(doc), ...fileProblems(doc)];
    let opened = 0;
    for (const f of doc.files ?? []) {
      if (!f.stored) continue;
      const bytes = open(readFileSync(join(src, f.stored)), pass);
      if (f.size && bytes.length !== f.size) found.push('a stored file has the wrong size');
      opened++;
    }
    if (found.length) {
      console.error(`backup check failed: ${[...new Set(found)].join('; ')}`);
      process.exit(1);
    }
    console.log(`backup check: opens with the passphrase, ${Object.keys(doc.tables).length} tables consistent, ${opened} files open`);
  } catch (e) {
    console.error(`backup check failed: ${e.message}`);
    process.exit(1);
  }
}
