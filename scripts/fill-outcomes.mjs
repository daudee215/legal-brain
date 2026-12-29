/**
 * Fill in each judgment's result ("Dismissed", "Bail granted"…) in the Case Law lists, read from the operative
 * paragraph of its stored text (scripts/lib/outcome.mjs). A result the court itself published (the SHC's disposal)
 * is kept, only tidied ("Dismissed Merit" → "Dismissed"). New imports do this themselves.
 *
 *   node scripts/fill-outcomes.mjs [court ...]     # default: every court in public/caselaw/
 */
import fs from 'node:fs';
import path from 'node:path';
import { judgmentOutcome, normaliseDisposal } from './lib/outcome.mjs';

const ROOT = path.join('public', 'caselaw');

/** The row with its result: the court's own word first, else the one read from the text. */
export function withOutcome(row, body) {
  const own = row.courtId === 'shc' && row.outcome ? normaliseDisposal(row.outcome) || row.outcome : '';
  const outcome = own || judgmentOutcome(body ?? [], row.caseNo ?? '', row.courtId);
  return outcome === (row.outcome ?? '') ? row : { ...row, outcome };
}

function main(courts) {
  for (const court of courts) {
    const file = path.join(ROOT, court, 'index.json');
    if (!fs.existsSync(file)) continue;
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    let found = 0;
    const next = index.map((row) => {
      const own = path.join(ROOT, court, `${row.id}.json`);
      const body = fs.existsSync(own) ? JSON.parse(fs.readFileSync(own, 'utf8')).body : [];
      const out = withOutcome(row, body);
      if (out.outcome) found++;
      return out;
    });
    fs.writeFileSync(file, JSON.stringify(next));
    console.log(`${court}: a result for ${found} of ${index.length} judgments`);
  }
}

if (process.argv[1]?.endsWith('fill-outcomes.mjs')) {
  const args = process.argv.slice(2);
  main(args.length ? args : fs.readdirSync(ROOT).filter((d) => fs.statSync(path.join(ROOT, d)).isDirectory()));
}
