#!/usr/bin/env node
/**
 * Builds the judgment full-text index: which judgments contain which words, and how often. No text is stored, only
 * word → judgment numbers, so the index can stay open while the judgments themselves are locked on the live site.
 *
 *   node scripts/build-fulltext.mjs            (npm run fulltext)
 *
 * Reads public/caselaw/<court>/<id>.json (header + body) and writes public/search/fulltext/:
 *   docs.json     { v, b, shards, common, ids: [...], len: [...] }  judgment number → id, and its length in words
 *   <n>.json      { "_": b, "<word>": "<base64 postings>" }          one file per shard; a word lives in shardOf(word)
 * `b` marks the build (a hash of the index, so an unchanged library gives the same files): the app compares it, as a
 * piece of one build read with the list of another would name the wrong judgments.
 * Words found in more than COMMON of all judgments ("court", "petition"…) are left out and listed in `common`:
 * they would match nearly everything.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodePostings, shardOf, textWords } from '../src/lib/fulltextTokens.mjs';

const ROOT = 'public/caselaw';
const OUT = 'public/search/fulltext';
const SHARDS = Number(process.env.FULLTEXT_SHARDS ?? 512);
const COMMON = 0.4;

const t0 = Date.now();
const ids = [];
const len = [];
/** word → [doc, count, doc, count, …] */
const postings = new Map();

for (const folder of readdirSync(ROOT).sort()) {
  let files;
  try {
    files = readdirSync(join(ROOT, folder)).filter((f) => f.endsWith('.json') && f !== 'index.json');
  } catch {
    continue; // a file, not a court folder
  }
  for (const f of files.sort()) {
    let j;
    try {
      j = JSON.parse(readFileSync(join(ROOT, folder, f), 'utf8'));
    } catch {
      continue;
    }
    if (!j?.id || !Array.isArray(j.body)) continue;
    const words = textWords([...(j.header ?? []), ...j.body].join('\n'));
    if (!words.length) continue;
    const doc = ids.length;
    ids.push(j.id);
    len.push(words.length);
    const counts = new Map();
    for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
    for (const [w, n] of counts) {
      let p = postings.get(w);
      if (!p) postings.set(w, (p = []));
      p.push(doc, n);
    }
  }
  console.log(`[fulltext] ${folder}: ${ids.length} judgments so far, ${postings.size} words`);
}

const maxDf = Math.floor(ids.length * COMMON);
const common = [];
const shards = Array.from({ length: SHARDS }, () => ({}));
let kept = 0;
for (const [w, p] of postings) {
  if (p.length / 2 > maxDf) {
    common.push(w);
    continue;
  }
  shards[shardOf(w, SHARDS)][w] = Buffer.from(encodePostings(p)).toString('base64');
  kept++;
}

common.sort();
const mark = createHash('sha256').update(JSON.stringify([ids, len, common]));
shards.forEach((s) => mark.update(JSON.stringify(s)));
const b = mark.digest('hex').slice(0, 12);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
let bytes = 0;
let biggest = 0;
shards.forEach((s, n) => {
  const body = JSON.stringify({ _: b, ...s });
  bytes += body.length;
  biggest = Math.max(biggest, body.length);
  writeFileSync(join(OUT, `${n}.json`), body);
});
const docs = JSON.stringify({ v: 2, b, shards: SHARDS, common, ids, len });
writeFileSync(join(OUT, 'docs.json'), docs);
console.log(
  `[fulltext] ${ids.length} judgments, ${kept} words (${common.length} too common), ${SHARDS} shards: ` +
    `${(bytes / 1e6).toFixed(1)} MB, largest ${(biggest / 1e3).toFixed(0)} kB; docs.json ${(docs.length / 1e3).toFixed(0)} kB; ` +
    `${((Date.now() - t0) / 1000).toFixed(0)} s`,
);
