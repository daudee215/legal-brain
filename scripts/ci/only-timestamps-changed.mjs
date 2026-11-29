/**
 * Exit 0 when a JSON file differs from its committed version only in volatile keys (times, error wording),
 * exit 1 when anything else changed (or the file is new). Used by the scheduled refresh workflows so a run that
 * found nothing new does not open a pull request just to move a date.
 *
 *   node scripts/ci/only-timestamps-changed.mjs public/statutes/meta.json generatedAt,checkedAt,updatedAt,error
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/** A copy of `value` without the given keys, at any depth. */
export function withoutKeys(value, keys) {
  if (Array.isArray(value)) return value.map((v) => withoutKeys(v, keys));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !keys.has(k)).map(([k, v]) => [k, withoutKeys(v, keys)]));
  }
  return value;
}

export function onlyKeysChanged(before, after, keys) {
  return JSON.stringify(withoutKeys(before, keys)) === JSON.stringify(withoutKeys(after, keys));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, list = 'generatedAt'] = process.argv.slice(2);
  if (!file) throw new Error('Usage: node scripts/ci/only-timestamps-changed.mjs <file.json> [key,key…]');
  let committed;
  try {
    committed = execFileSync('git', ['show', `HEAD:${file}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  } catch {
    process.exit(1); // not committed yet: a real change
  }
  const same = onlyKeysChanged(JSON.parse(committed), JSON.parse(fs.readFileSync(file, 'utf8')), new Set(list.split(',')));
  console.log(same ? `${file}: only ${list} changed` : `${file}: changed`);
  process.exit(same ? 0 : 1);
}
