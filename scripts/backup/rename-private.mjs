/**
 * After a move to a new project, people have new ids. Their private files (private cases, Law Books) sit in the opened
 * backup under the old id, users/<old id>/, while their records now say users/<new id>/. This renames the folders, so
 * the files can be uploaded as they are.
 *
 *   node scripts/backup/rename-private.mjs <out-dir> <people.csv>
 *
 * people.csv is written by restore.sql (restore-sql.mjs). Safe to run again after more people have signed up.
 */
import { existsSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Rename the folders of everyone in `csv` (old id,new id per line). `waiting` are folders of people not matched yet. */
export function renamePrivate(out, csv) {
  const users = join(out, 'files', 'users');
  if (!existsSync(users)) return { renamed: 0, waiting: 0 };
  const people = csv.split(/\r?\n/).filter(Boolean).map((line) => line.split(','));
  let renamed = 0;
  for (const [old, now] of people) {
    if (!ID.test(old) || !ID.test(now)) throw new Error('people.csv: each line must be an old id and a new id');
    if (old === now || !existsSync(join(users, old))) continue;
    renameSync(join(users, old), join(users, now));
    renamed++;
  }
  const known = new Set(people.map(([, now]) => now));
  return { renamed, waiting: readdirSync(users).filter((d) => !known.has(d)).length };
}

if (process.argv[1]?.endsWith('rename-private.mjs')) {
  const [out, list] = process.argv.slice(2);
  if (!out || !list) {
    console.error('usage: node scripts/backup/rename-private.mjs <out-dir> <people.csv>');
    process.exit(2);
  }
  try {
    const { renamed, waiting } = renamePrivate(out, readFileSync(list, 'utf8'));
    console.log(`private folders: ${renamed} renamed, ${waiting} belong to people who have not signed up again`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
