/**
 * Record the sections each judgment cites ("crpc-1898:497") in the Case Law lists, from its stored text
 * (scripts/lib/sections.mjs). Only sections that exist in a law's official full text are kept. New imports do this
 * themselves.
 * Also writes public/caselaw/sections.json: how many judgments cite each section, so a law page can say so.
 *
 *   node scripts/fill-sections.mjs [court ...]     # default: every court in public/caselaw/
 */
import fs from 'node:fs';
import path from 'node:path';
import { sectionsCited } from './lib/sections.mjs';

const ROOT = path.join('public', 'caselaw');
const FULL = path.join('public', 'statutes', 'full');

/** law id → the set of its section numbers, from public/statutes/full/. */
export function validSections(dir = FULL) {
  return Object.fromEntries(
    fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), new Set(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).sections.map((s) => s.no))]),
  );
}

function main(courts) {
  const valid = validSections();
  const counts = {};
  for (const court of courts) {
    const file = path.join(ROOT, court, 'index.json');
    if (!fs.existsSync(file)) continue;
    const index = JSON.parse(fs.readFileSync(file, 'utf8'));
    let found = 0;
    const next = index.map((row) => {
      const own = path.join(ROOT, court, `${row.id}.json`);
      if (!fs.existsSync(own)) return row;
      const { header = [], body = [] } = JSON.parse(fs.readFileSync(own, 'utf8'));
      const sections = sectionsCited([...header, ...body].join(' '), valid);
      if (sections.length) found++;
      for (const s of sections) counts[s] = (counts[s] ?? 0) + 1;
      const rest = { ...row };
      delete rest.sections;
      return sections.length ? { ...rest, sections } : rest;
    });
    fs.writeFileSync(file, JSON.stringify(next));
    console.log(`${court}: sections found for ${found} of ${index.length} judgments`);
  }
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(path.join(ROOT, 'sections.json'), JSON.stringify(sorted));
  console.log(`${Object.keys(sorted).length} sections cited`);
}

if (process.argv[1]?.endsWith('fill-sections.mjs')) {
  const args = process.argv.slice(2);
  // Counts are only right over every court, so a court list is for trying the extractor.
  main(args.length ? args : fs.readdirSync(ROOT).filter((d) => fs.statSync(path.join(ROOT, d)).isDirectory()));
}
