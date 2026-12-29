// Builds the Smart search index: one embedding per judgment (public/caselaw), per official statute index entry
// (public/statutes) and per summarised statute section (src/data/library.ts), with the model in
// scripts/search-model.mjs. Writes public/search/{caselaw,statutes,sections}.bin + .ids.json and meta.json — all
// committed, so a deploy never has to re-embed. Run it after adding judgments or refreshing the statutes:
//
//   npm run embeddings            (needs the model: it is fetched by `node scripts/fetch-search-model.mjs`)
//
// Items whose text has not changed reuse their previous vector, so a re-run only embeds what is new.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { CACHE_DIR, MODEL, PUBLIC_MODEL_DIR } from './search-model.mjs';
import { decodeVectorSet, dequantize, encodeVectorSet } from '../src/lib/semantic/vectors.ts';

const OUT = 'public/search';
const JUDGMENT_CHARS = 1000;
const BATCH = 16;

// Keeps letters, marks, digits, punctuation and spaces. Some court PDFs were set in fonts that map Urdu to private-use
// characters; that text is unreadable to the model and would make those judgments match every unfamiliar query.
const clean = (s) =>
  String(s ?? '')
    .replace(/[^\p{L}\p{M}\p{N}\p{P}\p{S}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

function judgmentTexts() {
  const out = [];
  for (const folder of readdirSync('public/caselaw')) {
    const dir = join('public/caselaw', folder);
    if (!statSync(dir).isDirectory() || !existsSync(join(dir, 'index.json'))) continue;
    for (const j of JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'))) {
      let body = [];
      try {
        body = JSON.parse(readFileSync(join(dir, `${j.id}.json`), 'utf8')).body ?? [];
      } catch {
        /* index row without a text file: title and summary only */
      }
      const head = [j.title, j.citation, j.caseNo && j.caseNo.toLowerCase() !== j.title.toLowerCase() ? j.caseNo : '', (j.tags ?? []).join(', ')].map(clean).filter(Boolean).join('. ');
      const summary = clean(j.summary).replace(/…$/, '');
      let rest = clean(body.join(' '));
      // the index summary is usually the judgment's opening lines; don't spend the budget on them twice
      if (summary && rest.startsWith(summary.slice(0, 80))) rest = rest.slice(summary.length);
      const text = `${head}. ${`${summary} ${rest}`.trim().slice(0, JUDGMENT_CHARS)}`;
      out.push({ id: j.id, text });
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

function statuteTexts() {
  const meta = JSON.parse(readFileSync('public/statutes/meta.json', 'utf8'));
  const out = [];
  for (const s of meta.sources) {
    const file = join('public/statutes', `${s.id}.json`);
    if (!existsSync(file)) continue;
    for (const l of JSON.parse(readFileSync(file, 'utf8'))) {
      const text = [l.title, `${l.kind}, ${s.province === 'Federal' ? 'Federal (Pakistan)' : s.province}`, l.dept, l.repealed ? 'Repealed' : ''].map(clean).filter(Boolean).join('. ');
      out.push({ id: l.id, text });
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** The summarised statutes in src/data/library.ts (type-stripped and run in a sandbox; only `statutes` is read, so whatever it imports may be empty). */
export function sectionTexts() {
  const src = readFileSync('src/data/library.ts', 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(js, { module: mod, exports: mod.exports, require: () => new Proxy({}, { get: () => [] }) });
  const out = [];
  for (const st of mod.exports.statutes) {
    for (const sec of st.sections) {
      out.push({ id: `${st.id}#${sec.no}`, text: `${st.title}, ${st.year}. Section ${sec.no}: ${sec.heading}. ${clean(sec.text)}` });
    }
  }
  return out;
}

function previous(set) {
  try {
    const ids = JSON.parse(readFileSync(join(OUT, `${set}.ids.json`), 'utf8'));
    const meta = JSON.parse(readFileSync(join(OUT, 'meta.json'), 'utf8'));
    if (meta.model !== MODEL.id || meta.revision !== MODEL.revision) return new Map();
    const bin = readFileSync(join(OUT, `${set}.bin`));
    const vs = decodeVectorSet(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), ids.ids);
    const m = new Map();
    ids.ids.forEach((id, i) => m.set(`${id}\u0000${ids.hashes[i]}`, dequantize(vs.data.subarray(i * vs.dims, (i + 1) * vs.dims), vs.scales[i])));
    return m;
  } catch {
    return new Map();
  }
}

async function main() {
  if (!existsSync(join(CACHE_DIR, MODEL.id, 'onnx/model_quantized.onnx'))) {
    console.error('The model is not downloaded yet: run `node scripts/fetch-search-model.mjs` first.');
    process.exit(1);
  }
  const { env, pipeline } = await import('@huggingface/transformers');
  env.allowRemoteModels = false;
  env.localModelPath = `${resolve(CACHE_DIR)}/`;
  const extractor = await pipeline('feature-extraction', MODEL.id, { dtype: MODEL.dtype });
  mkdirSync(OUT, { recursive: true });

  const sets = { caselaw: judgmentTexts(), statutes: statuteTexts(), sections: sectionTexts() };
  const metaSets = {};
  for (const [set, items] of Object.entries(sets)) {
    const old = previous(set);
    const hashes = items.map((it) => hash(it.text));
    const vectors = items.map((it, i) => old.get(`${it.id}\u0000${hashes[i]}`) ?? null);
    const todo = items.map((_, i) => i).filter((i) => !vectors[i]);
    const t0 = Date.now();
    for (let b = 0; b < todo.length; b += BATCH) {
      const idx = todo.slice(b, b + BATCH);
      const out = await extractor(idx.map((i) => MODEL.passagePrefix + items[i].text), { pooling: MODEL.pooling, normalize: MODEL.normalize });
      idx.forEach((i, k) => (vectors[i] = Float32Array.from(out.data.subarray(k * MODEL.dims, (k + 1) * MODEL.dims))));
      if ((b / BATCH) % 25 === 0) process.stdout.write(`\r${set}: ${Math.min(b + BATCH, todo.length)}/${todo.length} embedded`);
    }
    if (todo.length) process.stdout.write(`\r${set}: ${todo.length}/${todo.length} embedded in ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
    else console.log(`${set}: unchanged (${items.length} items)`);
    const bin = encodeVectorSet(vectors, MODEL.dims);
    const ids = { ids: items.map((it) => it.id), hashes };
    writeFileSync(join(OUT, `${set}.bin`), bin);
    writeFileSync(join(OUT, `${set}.ids.json`), JSON.stringify(ids));
    metaSets[set] = { count: items.length, bytes: bin.byteLength + Buffer.byteLength(JSON.stringify(ids)) };
  }

  // the one-time download a user's browser makes the first time Smart search is switched on
  let downloadBytes = 0;
  try {
    const m = JSON.parse(readFileSync(join(PUBLIC_MODEL_DIR, 'manifest.json'), 'utf8'));
    downloadBytes = [...m.files, ...m.runtime].reduce((n, f) => n + f.size, 0);
  } catch {
    downloadBytes = MODEL.files.reduce((n, f) => n + f.size, 0);
  }
  const meta = {
    model: MODEL.id,
    base: MODEL.base,
    licence: MODEL.licence,
    revision: MODEL.revision,
    dtype: MODEL.dtype,
    dims: MODEL.dims,
    pooling: MODEL.pooling,
    normalize: MODEL.normalize,
    queryPrefix: MODEL.queryPrefix,
    passagePrefix: MODEL.passagePrefix,
    quantisation: 'int8 per vector (scale = max|v|/127)',
    downloadBytes,
    sets: metaSets,
  };
  writeFileSync(join(OUT, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  console.log(`Smart search index written to ${OUT}:`, Object.entries(metaSets).map(([k, v]) => `${k} ${v.count} (${(v.bytes / 1e6).toFixed(2)} MB)`).join(', '));
}

if (process.argv[1]?.endsWith('build-embeddings.mjs')) main();
