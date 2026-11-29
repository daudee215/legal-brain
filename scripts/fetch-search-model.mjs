// Runs before every build (npm prebuild/predev). Puts what Smart search needs in the browser under public/search/:
//   runtime/  transformers.js and the ONNX Runtime WebAssembly engine, copied from node_modules
//   model/    the sentence-embedding model (scripts/search-model.mjs), downloaded from Hugging Face ONCE at build time
//             into .cache/search-model (checked by SHA-256), then copied here — big files split into parts.
// Both folders are gitignored; nothing here is ever fetched from another website by the app itself.
//
// A failed download never fails the build: the site still works, Smart search just reports it isn't available and
// keyword search carries on. Set SKIP_SEARCH_MODEL=1 to skip the download (the runtime is still copied).
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, existsSync, mkdirSync, openSync, readSync, closeSync, rmSync, statSync, writeFileSync, renameSync, createWriteStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { CACHE_DIR, MODEL, PART_BYTES, PUBLIC_MODEL_DIR, PUBLIC_RUNTIME_DIR } from './search-model.mjs';

function findPackageDir(name) {
  for (const dir of [join('node_modules', '@huggingface/transformers/node_modules', name), join('node_modules', name)]) {
    if (existsSync(join(dir, 'package.json'))) return dir;
  }
  throw new Error(`${name} is not installed (npm ci)`);
}

function copyRuntime() {
  mkdirSync(PUBLIC_RUNTIME_DIR, { recursive: true });
  // transformers.min.js bundles its own copy of onnxruntime-web; on the WebAssembly (CPU) backend it loads the asyncify build of the same version
  copyFileSync(join(findPackageDir('@huggingface/transformers'), 'dist/transformers.min.js'), join(PUBLIC_RUNTIME_DIR, 'transformers.min.js'));
  const ort = join(findPackageDir('onnxruntime-web'), 'dist');
  for (const f of ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm']) copyFileSync(join(ort, f), join(PUBLIC_RUNTIME_DIR, f));
}

async function hashFile(path, algo) {
  const h = createHash(algo);
  if (algo === 'sha1') h.update(`blob ${statSync(path).size}\0`); // git blob id
  await pipeline(createReadStream(path), h);
  return h.digest('hex');
}

const verified = async (path, f) => existsSync(path) && statSync(path).size === f.size && (f.sha256 ? (await hashFile(path, 'sha256')) === f.sha256 : (await hashFile(path, 'sha1')) === f.gitSha1);

async function download(f, dest) {
  const url = `https://huggingface.co/${MODEL.id}/resolve/${MODEL.revision}/${f.path}`;
  const res = await fetch(url, { headers: { 'user-agent': 'wakeel-pro-build' } });
  if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
  mkdirSync(dirname(dest), { recursive: true });
  const tmp = `${dest}.download`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
  if (!(await verified(tmp, f))) {
    rmSync(tmp, { force: true });
    throw new Error(`${f.path}: downloaded file does not match the pinned checksum`);
  }
  renameSync(tmp, dest);
}

/** Copies `src` to the public folder, in parts when it is bigger than PART_BYTES. Returns the part count (0 = whole file). */
function publish(src, dest) {
  mkdirSync(dirname(dest), { recursive: true });
  const size = statSync(src).size;
  if (size <= PART_BYTES) {
    copyFileSync(src, dest);
    return 0;
  }
  const parts = Math.ceil(size / PART_BYTES);
  const fd = openSync(src, 'r');
  try {
    for (let i = 0; i < parts; i++) {
      const len = Math.min(PART_BYTES, size - i * PART_BYTES);
      const buf = Buffer.alloc(len);
      readSync(fd, buf, 0, len, i * PART_BYTES);
      writeFileSync(`${dest}.${String(i).padStart(3, '0')}`, buf);
    }
  } finally {
    closeSync(fd);
  }
  return parts;
}

async function main() {
  copyRuntime();
  if (process.env.SKIP_SEARCH_MODEL === '1') {
    console.log('Smart search: model download skipped (SKIP_SEARCH_MODEL=1)');
    return;
  }
  const cacheRoot = join(CACHE_DIR, MODEL.id);
  for (const f of MODEL.files) {
    const p = join(cacheRoot, f.path);
    if (await verified(p, f)) continue;
    console.log(`Smart search: downloading ${f.path} (${(f.size / 1e6).toFixed(1)} MB) from Hugging Face…`);
    await download(f, p);
  }
  const outRoot = join(PUBLIC_MODEL_DIR, MODEL.id);
  rmSync(outRoot, { recursive: true, force: true });
  const files = MODEL.files.map((f) => ({ path: f.path, size: f.size, parts: publish(join(cacheRoot, f.path), join(outRoot, f.path)) }));
  const runtime = ['transformers.min.js', 'ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'].map((f) => ({ path: f, size: statSync(join(PUBLIC_RUNTIME_DIR, f)).size }));
  const manifest = { model: MODEL.id, revision: MODEL.revision, dtype: MODEL.dtype, dims: MODEL.dims, partBytes: PART_BYTES, files, runtime };
  writeFileSync(join(PUBLIC_MODEL_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const mb = [...files, ...runtime].reduce((n, f) => n + f.size, 0) / 1e6;
  console.log(`Smart search: model and runtime ready in public/search (${mb.toFixed(0)} MB one-time download for a user)`);
}

main().catch((e) => {
  // never fail the build over this: Smart search simply says it is unavailable
  console.warn(`Smart search: WARNING — ${e.message}. The site will build, but Smart search will be unavailable.`);
});
