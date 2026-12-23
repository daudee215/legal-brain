/**
 * Apply scripts/lib/redact.mjs to judgments already in the library.
 *
 *   node scripts/redact-library.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { redactLines, redactPersonal } from './lib/redact.mjs';

const ROOT = path.join('public', 'caselaw');
let judgments = 0;
for (const folder of fs.readdirSync(ROOT, { withFileTypes: true }).filter((e) => e.isDirectory())) {
  const dir = path.join(ROOT, folder.name);
  const file = path.join(dir, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let changed = false;
  for (const row of index) {
    let hit = false;
    const clean = (value) => {
      const next = redactPersonal(value);
      if (next !== value) hit = true;
      return next;
    };
    for (const key of ['title', 'caseNo', 'summary']) if (row[key]) row[key] = clean(row[key]);
    const own = path.join(dir, `${row.id}.json`);
    if (fs.existsSync(own)) {
      const text = JSON.parse(fs.readFileSync(own, 'utf8'));
      const before = JSON.stringify(text);
      for (const part of ['header', 'body']) {
        if (!text[part]) continue;
        const next = redactLines(text[part]);
        if (next.join('\n') !== text[part].join('\n')) hit = true;
        text[part] = next;
      }
      if (JSON.stringify(text) !== before) fs.writeFileSync(own, JSON.stringify(text));
    }
    if (hit) {
      row.redacted = true;
      changed = true;
      judgments++;
    }
  }
  if (changed) fs.writeFileSync(file, JSON.stringify(index));
}
console.log(`Removed personal numbers from ${judgments} judgments.`);
