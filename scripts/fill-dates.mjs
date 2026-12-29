/**
 * Correct the date of each Supreme Court judgment in the Case Law list, read again from how its stored text ends
 * (scripts/lib/decision-date.mjs). Changes only `date` and `dateKnown` in public/caselaw/sc/index.json; the judgments
 * added from the court's own list keep its date when their text gives none. New imports do this themselves.
 *
 *   node scripts/fill-dates.mjs            # then `npm run precedents`, which sorts citing judgments by date
 */
import fs from 'node:fs';
import path from 'node:path';
import { dateDecided, endsOf, filingYear } from './lib/decision-date.mjs';

/** The row with the date its text gives. */
export function withDate(row, { header, body }) {
  const read = dateDecided(...endsOf(header, body), filingYear(row));
  const listed = /\/Judgments\//.test(row.source ?? '') && row.dateKnown;
  if (!read.date || (listed && !read.dateKnown)) return row;
  return read.date === row.date && read.dateKnown === row.dateKnown ? row : { ...row, date: read.date, dateKnown: read.dateKnown };
}

function main() {
  const dir = path.join('public', 'caselaw', 'sc');
  const file = path.join(dir, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  let day = 0;
  let year = 0;
  const next = index.map((row) => {
    const own = path.join(dir, `${row.id}.json`);
    const out = fs.existsSync(own) ? withDate(row, JSON.parse(fs.readFileSync(own, 'utf8'))) : row;
    if (out !== row) {
      if (out.dateKnown) day++;
      else year++;
      if (process.env.DEBUG) console.log(`${row.id}: ${row.date} ${row.dateKnown} → ${out.date} ${out.dateKnown}`);
    }
    return out;
  });
  next.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  if (day + year) fs.writeFileSync(file, JSON.stringify(next));
  console.log(`sc: ${day} judgments given their date, ${year} given only a year; ${next.filter((r) => r.dateKnown).length} of ${next.length} now have a full date`);
}

if (process.argv[1]?.endsWith('fill-dates.mjs')) main();
