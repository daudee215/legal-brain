/**
 * Build the "Most cited" precedents index from the judgments already in the Case Law library.
 *
 *   npm run precedents        (run after any scripts/import-*-judgments.mjs; Node 22.18+ loads the .ts import directly)
 *
 * Reads public/caselaw/<court>/<id>.json, finds every law-report or neutral citation in each judgment's text
 * (src/lib/citations.ts), and writes:
 *   public/caselaw/precedents.json       — one row per cited citation, most cited first
 *   public/caselaw/precedents-meta.json  — totals and when it was built
 *   public/caselaw/case-links.json       — per judgment, the judgments of ours it cites: by citation, or by case
 *                                          number (scripts/lib/caseRefs.mjs)
 *
 * Only facts are kept: the citation, the case name as the citing judgments write it, how many judgments cite it,
 * which ones, and the words they use about it ("relied on", "distinguished"…). No law-report text is copied.
 *
 * Row keys (kept short; the file is fetched by the browser):
 *   c  citation, normalised ("PLD 2015 SC 354")
 *   t  case name read from the citing text (most common spelling), if any
 *   n  number of judgments citing it (honest even when `i` is capped)
 *   i  indexes into `j` of citing judgments (at most MAX_IDS)
 *   x  treatment counts { r: relied, f: followed, d: distinguished, o: overruled, rf: referred }
 *   h  id of the judgment itself, when the library holds it
 * `v` is 2 since "overruled" is counted only where the words say it of that very case (src/lib/citations.ts). The app
 * hides that count from older files (src/lib/precedents.ts), so a lawyer checks those rows before a new file is merged.
 */
import fs from 'node:fs';
import path from 'node:path';
import { caseNameBefore, findCitations, treatmentNear } from '../src/lib/citations.ts';
import { caseKey, matchCaseRefs } from './lib/caseRefs.mjs';

const ROOT = path.join(process.cwd(), 'public', 'caselaw');
const FOLDERS = ['sc', 'shc', 'lhc', 'ihc', 'phc', 'gbsac', 'pakistancaselaw'];
const MAX_IDS = 200;
const MAX_BYTES = 3 * 1024 * 1024;
const TREAT_KEY = { relied: 'r', followed: 'f', distinguished: 'd', overruled: 'o', referred: 'rf' };

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

// ---- the library: who we hold, and under which citation ----
const judgments = [];
for (const folder of FOLDERS) {
  const dir = path.join(ROOT, folder);
  if (!fs.existsSync(dir)) continue;
  for (const j of readJson(path.join(dir, 'index.json'))) judgments.push({ ...j, folder });
}
const ownCitations = new Map(); // normalised citation → judgment id
for (const j of judgments) {
  if (!j.citation) continue;
  for (const c of findCitations(j.citation)) if (!ownCitations.has(c.cite)) ownCitations.set(c.cite, j.id);
}

// Each court's judgments by case number; a number two of ours share is too unclear to link.
const byCaseNo = new Map(); // folder → Map(key → judgment)
for (const folder of FOLDERS) {
  const own = new Map();
  const shared = new Set();
  for (const j of judgments.filter((x) => x.folder === folder)) {
    const k = caseKey(j.caseNo);
    if (!k) continue;
    if (own.has(k)) shared.add(k);
    else own.set(k, j);
  }
  for (const k of shared) own.delete(k);
  byCaseNo.set(folder, own);
}
/** citing id → [our id, the reference as written][] */
const links = {};
let linkCount = 0;

// ---- scan every judgment ----
/** @type {Map<string, { ids: string[], names: Map<string, { n: number, text: string }>, x: Record<string, number> }>} */
const cited = new Map();
let scanned = 0;
let withCitations = 0;
let mentions = 0;
for (const j of judgments) {
  const file = path.join(ROOT, j.folder, `${j.id}.json`);
  if (!fs.existsSync(file)) continue;
  const body = readJson(file).body;
  if (!Array.isArray(body)) continue;
  scanned++;
  const self = new Set(j.citation ? findCitations(j.citation).map((c) => c.cite) : []);
  /** per judgment: citation → { names: Set, treatments: Set } */
  const here = new Map();
  for (const para of body) {
    if (typeof para !== 'string' || !para) continue;
    const found = findCitations(para);
    let floor = 0;
    found.forEach((c, k) => {
      if (!self.has(c.cite)) {
        let e = here.get(c.cite);
        if (!e) here.set(c.cite, (e = { names: new Set(), treatments: new Set() }));
        const name = caseNameBefore(para, c.start, floor);
        if (name) e.names.add(name);
        for (const t of treatmentNear(para, c.start, c.end, found[k + 1]?.start)) e.treatments.add(t);
      }
      floor = c.end;
    });
  }
  if (here.size) withCitations++;
  // The judgments of ours it cites: by citation (any, even one cited only here), then by case number.
  const mine = new Map();
  for (const cite of here.keys()) {
    const ours = ownCitations.get(cite);
    if (ours && ours !== j.id && !mine.has(ours)) mine.set(ours, cite);
  }
  for (const { id, ref } of matchCaseRefs(j, body.join('\n'), byCaseNo.get(j.folder))) if (!mine.has(id)) mine.set(id, ref);
  if (mine.size) {
    links[j.id] = [...mine];
    linkCount += mine.size;
  }
  for (const [cite, e] of here) {
    mentions++;
    let row = cited.get(cite);
    if (!row) cited.set(cite, (row = { ids: [], names: new Map(), x: {} }));
    row.ids.push(j.id);
    for (const name of e.names) {
      const key = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const v = row.names.get(key);
      if (v) v.n++;
      else row.names.set(key, { n: 1, text: name });
    }
    for (const t of e.treatments) row.x[TREAT_KEY[t]] = (row.x[TREAT_KEY[t]] ?? 0) + 1;
  }
}

// ---- rows, most cited first; citing judgments newest first ----
const dateOf = new Map(judgments.map((j) => [j.id, j.date || '']));
const rows = [...cited.entries()]
  .map(([c, r]) => ({ c, ...r, n: r.ids.length }))
  .sort((a, b) => b.n - a.n || a.c.localeCompare(b.c));

function build(list) {
  const idIndex = new Map();
  const ids = [];
  const p = list.map((r) => {
    const best = [...r.names.values()].sort((a, b) => b.n - a.n || a.text.length - b.text.length)[0];
    const citing = [...r.ids].sort((a, b) => (dateOf.get(b) ?? '').localeCompare(dateOf.get(a) ?? '')).slice(0, MAX_IDS);
    const row = { c: r.c };
    if (best) row.t = best.text;
    row.n = r.n;
    row.i = citing.map((id) => {
      if (!idIndex.has(id)) {
        idIndex.set(id, ids.length);
        ids.push(id);
      }
      return idIndex.get(id);
    });
    if (Object.keys(r.x).length) row.x = r.x;
    const ours = ownCitations.get(r.c);
    if (ours) row.h = ours;
    return row;
  });
  return { ids, p };
}

let { ids, p } = build(rows);
const meta = { judgments: scanned, withCitations, distinct: rows.length, listed: rows.length, mentions, minCount: 1, generatedAt: '' };
if (Buffer.byteLength(JSON.stringify({ v: 2, m: meta, j: ids, p })) > MAX_BYTES) {
  // too big for the browser: leave out citations only one judgment mentions (the totals above stay honest)
  ({ ids, p } = build(rows.filter((r) => r.n > 1)));
  meta.listed = p.length;
  meta.minCount = 2;
}
// Keep the last build time when nothing else changed, so an unchanged index is written back byte for byte
// (the scheduled refresh opens a pull request only when there is a real change).
const output = (generatedAt) => JSON.stringify({ v: 2, m: { ...meta, generatedAt }, j: ids, p });
let previousAt = '';
try {
  previousAt = readJson(path.join(ROOT, 'precedents-meta.json')).generatedAt ?? '';
} catch {
  previousAt = '';
}
const unchanged = previousAt && fs.existsSync(path.join(ROOT, 'precedents.json')) && fs.readFileSync(path.join(ROOT, 'precedents.json'), 'utf8') === output(previousAt);
meta.generatedAt = unchanged ? previousAt : new Date().toISOString();
const json = output(meta.generatedAt);
fs.writeFileSync(path.join(ROOT, 'precedents.json'), json);
fs.writeFileSync(path.join(ROOT, 'precedents-meta.json'), JSON.stringify(meta, null, 2) + '\n');
fs.writeFileSync(path.join(ROOT, 'case-links.json'), JSON.stringify({ v: 1, l: Object.fromEntries(Object.entries(links).sort(([a], [b]) => a.localeCompare(b))) }));

console.log(`${scanned} judgments scanned, ${withCitations} cite earlier cases; ${mentions} citations, ${rows.length} distinct; ${meta.listed} listed (${(Buffer.byteLength(json) / 1024).toFixed(0)} KB)`);
console.log(`${linkCount} links to judgments of ours, from ${Object.keys(links).length} judgments (case-links.json)`);
console.log('Most cited:');
for (const r of p.slice(0, 15)) console.log(`  ${String(r.n).padStart(4)}  ${r.c}${r.t ? `  — ${r.t}` : ''}${r.h ? `  [${r.h}]` : ''}`);
