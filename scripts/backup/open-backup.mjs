/**
 * Unlock an off-site backup made by offsite-backup.mjs, on your own computer.
 *
 *   BACKUP_PASSPHRASE=… node scripts/backup/open-backup.mjs <backup-dir> <out-dir>
 *
 * Writes <out-dir>/backup.json (every table) and <out-dir>/files/<original path> (every stored file).
 * The output is unencrypted client data: keep it on your own machine and delete it when done.
 * See docs/backups.md for putting a chamber back into Supabase.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { open } from './crypto.mjs';

/** Keep a stored path inside the output folder, whatever it contains. */
export function safeRelative(p) {
  const n = normalize(String(p)).replace(/^([/\\]|\.\.[/\\])+/, '');
  if (!n || n.startsWith('..')) throw new Error(`unsafe path in backup: ${p}`);
  return n;
}

if (process.argv[1]?.endsWith('open-backup.mjs')) {
  const [src, out] = process.argv.slice(2);
  const pass = process.env.BACKUP_PASSPHRASE;
  if (!src || !out || !pass) {
    console.error('usage: BACKUP_PASSPHRASE=… node scripts/backup/open-backup.mjs <backup-dir> <out-dir>');
    process.exit(2);
  }
  try {
    const doc = JSON.parse(open(readFileSync(join(src, 'data.wpb')), pass).toString('utf8'));
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, 'backup.json'), JSON.stringify(doc, null, 2));
    let n = 0;
    for (const f of doc.files ?? []) {
      if (!f.stored) continue;
      const dest = join(out, 'files', safeRelative(f.path));
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, open(readFileSync(join(src, f.stored)), pass));
      n++;
    }
    const counts = Object.entries(doc.tables).map(([k, v]) => `${k} ${v.length}`).join(', ');
    console.log(`backup from ${doc.takenAt}: ${counts}; ${n} files`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
