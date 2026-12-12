/**
 * When a law gets its own page (an id in LAWS, scripts/import-sc-judgments.mjs), the judgments already in the
 * library that cite it are linked to it here, from their stored text, without importing them again.
 *
 *   node scripts/relink-statutes.mjs [court ...]     # default: every court in public/caselaw/
 *
 * Only adds links: a law a judgment is already linked to stays linked, and nothing else in the index changes.
 * New imports find all the laws themselves, with the same LAWS list.
 */
import fs from 'node:fs';
import path from 'node:path';
import { LAWS } from './import-sc-judgments.mjs';

const ROOT = path.join('public', 'caselaw');

export function relink(row, text) {
  const found = LAWS.filter(([id, , re]) => id && re.test(text)).map(([id]) => id);
  const next = [...row.statutesCited, ...found.filter((id) => !row.statutesCited.includes(id))];
  return next.length === row.statutesCited.length ? row : { ...row, statutesCited: next };
}

function main(courts) {
  for (const court of courts) {
    const file = path.join(ROOT, court, 'index.json');
    if (!fs.existsSync(file)) continue;
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = 0;
    let missing = 0;
    const next = index.map((row) => {
      const own = path.join(ROOT, court, `${row.id}.json`);
      if (!fs.existsSync(own)) {
        missing++;
        return row;
      }
      const { header = '', body = '', text = '' } = JSON.parse(fs.readFileSync(own, 'utf8'));
      const out = relink(row, [header, body, text].join('\n'));
      if (out !== row) changed++;
      return out;
    });
    if (changed) fs.writeFileSync(file, JSON.stringify(next));
    console.log(`${court}: ${changed} of ${index.length} judgments linked to more laws${missing ? ` (${missing} without a stored text)` : ''}`);
  }
}

if (process.argv[1]?.endsWith('relink-statutes.mjs')) {
  const args = process.argv.slice(2);
  main(args.length ? args : fs.readdirSync(ROOT).filter((d) => fs.statSync(path.join(ROOT, d)).isDirectory()));
}
