/**
 * Build public/caselaw/gbsac/ from the cache filled by fetch-gbsac-judgments.mjs.
 *
 *   node scripts/import-gbsac-judgments.mjs [cache-dir] [--merge]
 *
 *   node scripts/import-gbsac-judgments.mjs --tidy    only the titles, benches and dates again, from the stored texts
 *
 * This court's orders often carry only the hearing date. "Order dated" is taken as the decision date; a hearing
 * date gives the year alone (dateKnown false), since a reserved judgment may be announced later.
 */
import fs from 'node:fs';
import path from 'node:path';
import { importJudgments } from './high-court-import.mjs';
import { parseDate } from './import-sc-judgments.mjs';

const OUT = path.join('public', 'caselaw', 'gbsac');

/** "Sharafat Ali v. Provincial GovernmentDownload", "National Bank.Versus Karim" → a plain "A v. B". */
export const tidyTitle = (title) =>
  title
    .replace(/\s*Download\s*$/i, '')
    .replace(/[\s.,]*(?:\bv\.\s|V(?:ERSUS|ersus)(?![a-z])|\bversus\b|\b[Vv][Ss]\.?(?=\s))\s*/, ' v. ')
    .replace(/\s+/g, ' ')
    .replace(/[\s.,]+$/, '')
    .trim();

// The order under appeal, wrapped on the cover page: "AGAINST THE IMPUGNED" / "ORDER DATED 29-04-2013 PASSED BY THE SINGLE".
const APPEALED_BEFORE = /(?:against|impugned|judge?ment|its|the|\/)\s*$/i;
const APPEALED_AFTER = /^[\s,]*(?:passed|by|of|whereby|regarding)\b|^.{0,30}\bchief\s+court\b/i;

// Only a label at the start of its own line counts: "order dated …" in running text is the order under appeal.
const dated = (lines, label, start = '^\\s*') =>
  lines.flatMap((line, i) => {
    const found = line.match(new RegExp(`${start}(?:${label})[\\s:\\-–—]*(\\d{1,2}\\s*[./-]\\s*\\d{1,2}\\s*[./-]\\s*\\d{4})(.*)`, 'i'));
    if (/^\s*order\s+dated/i.test(found?.[0] ?? '') && (APPEALED_BEFORE.test(lines[i - 1] ?? '') || APPEALED_AFTER.test(found[2]))) return [];
    const date = found && parseDate(found[1].replace(/\s+/g, ''));
    // The court's own judgments start in this century.
    return date && date >= '2000' ? [date] : [];
  });

export function datesFrom(lines) {
  // A hearing date is always this case's own, so it may sit inside a paragraph.
  const [heard = ''] = dated(lines, 'dates? of hearing', '\\b');
  // Nothing is decided before it is heard: an earlier date is an order made on the way.
  const decided = dated(lines, 'order dated|date of (?:order|decision|judge?ment)|date of announcement(?: of (?:order|judge?ment))?|date of detail(?:ed)? (?:order|judge?ment)|announced(?: on)?').find((date) => date >= heard);
  if (decided) return { date: decided, dateKnown: true };
  return heard ? { date: `${heard.slice(0, 4)}-01-01`, dateKnown: false } : { date: '', dateKnown: false };
}

/** Fragments the Bench reader takes for judges on this court's cover pages. */
const NOT_A_JUDGE = /Retired|\(Rtd\)|Respondent|Petitioner|^Justice Qazi$/i;

function finish() {
  const file = path.join(OUT, 'index.json');
  const index = JSON.parse(fs.readFileSync(file, 'utf8')).map((row) => {
    const next = { ...row, title: tidyTitle(row.title), judges: row.judges.filter((name) => !NOT_A_JUDGE.test(name)) };
    const { header, body } = JSON.parse(fs.readFileSync(path.join(OUT, `${row.id}.json`), 'utf8'));
    return { ...next, ...datesFrom([...header, ...body].flatMap((part) => part.split('\n'))) };
  });
  index.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  fs.writeFileSync(file, JSON.stringify(index));
  console.log(`gbsac: ${index.filter((j) => j.dateKnown).length} with a decision date, ${index.filter((j) => !j.dateKnown && j.date).length} with a year only, ${index.filter((j) => !j.date).length} undated`);
}

if (process.argv[1]?.endsWith('import-gbsac-judgments.mjs')) {
  const [dir, ...flags] = process.argv.slice(2);
  const imported = dir === '--tidy' ? Promise.resolve() : importJudgments('gbsac', dir?.startsWith('--') ? undefined : dir, { merge: [dir, ...flags].includes('--merge') });
  imported
    .then(finish)
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
