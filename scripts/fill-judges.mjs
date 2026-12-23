/**
 * Judges in the Case Law lists: one spelling per judge across a court's judgments, and the Bench read from the text
 * of judgments that have none (scripts/lib/judges.mjs). Run after an import.
 *
 *   node scripts/fill-judges.mjs [court ...]     # default: the high courts and the Supreme Court
 */
import fs from 'node:fs';
import path from 'node:path';
import { benchFromText, makeRoster } from './lib/judges.mjs';

const ROOT = path.join('public', 'caselaw');
const COURTS = ['sc', 'lhc', 'shc', 'phc', 'ihc', 'gbsac'];

export function fillJudges(index, readLines) {
  const roster = makeRoster(index);
  let renamed = 0;
  let found = 0;
  const next = index.map((row) => {
    const names = [...new Set((row.judges ?? []).flatMap(roster.names))];
    let judges = names;
    if (!judges.length) {
      const lines = readLines(row);
      judges = lines.length ? benchFromText(lines, roster, Number(row.date?.slice(0, 4)) || 0) : [];
      if (judges.length) found++;
    } else if (judges.join('|') !== (row.judges ?? []).join('|')) renamed++;
    return judges.join('|') === (row.judges ?? []).join('|') ? row : { ...row, judges };
  });
  return { next, renamed, found, roster };
}

function main(courts) {
  for (const court of courts) {
    const file = path.join(ROOT, court, 'index.json');
    if (!fs.existsSync(file)) continue;
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    const readLines = (row) => {
      const own = path.join(ROOT, court, `${row.id}.json`);
      if (!fs.existsSync(own)) return [];
      const j = JSON.parse(fs.readFileSync(own, 'utf8'));
      return [...(j.header ?? []), ...(j.body ?? [])];
    };
    const { next, renamed, found, roster } = fillJudges(index, readLines);
    fs.writeFileSync(file, JSON.stringify(next));
    const none = next.filter((row) => !row.judges?.length).length;
    console.log(`${court}: ${roster.judges.length} judges on the roster; names tidied in ${renamed} judgments, a Bench found for ${found}; ${none} still without one`);
  }
}

if (process.argv[1]?.endsWith('fill-judges.mjs')) {
  const args = process.argv.slice(2);
  main(args.length ? args : COURTS);
}
