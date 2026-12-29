/// <reference lib="webworker" />
/**
 * Smart search worker: runs the sentence-embedding model and scores the library index off the main thread.
 *
 * Everything comes from this site: transformers.js and the ONNX Runtime engine from /search/runtime/, the model
 * from /search/model/ (both copied there at build time by scripts/fetch-search-model.mjs), the index from
 * /search/*.bin. Remote models are switched off, so nothing is ever requested from Hugging Face or a CDN.
 * The model is cached by the browser (Cache API) after the first download.
 */
import { decodeVectorSet, topK, type SemanticHit, type VectorSet } from './vectors';
import { joinParts, partKey } from './parts';
import { CACHE_NAME, type SearchSet, type ToWorker, type FromWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

interface Manifest {
  model: string;
  revision: string;
  partBytes: number;
  files: { path: string; size: number; parts: number }[];
  runtime: { path: string; size: number }[];
}
interface Meta {
  model: string;
  revision: string;
  dims: number;
  queryPrefix: string;
  pooling: 'mean';
  normalize: boolean;
  dtype: string;
}
type Extractor = (text: string, opts: { pooling: string; normalize: boolean }) => Promise<{ data: Float32Array }>;

const origin = self.location.origin;
const post = (m: FromWorker) => self.postMessage(m);

let ready: Promise<{ extractor: Extractor; meta: Meta }> | null = null;
const sets = new Map<SearchSet, Promise<VectorSet>>();

async function json<T>(path: string): Promise<T> {
  const r = await fetch(`${origin}${path}`);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
}

/** Counts downloaded bytes for the progress bar. */
function counting(body: ReadableStream<Uint8Array>, onBytes: (n: number) => void): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream({
    async pull(c) {
      const { done, value } = await reader.read();
      if (done) return c.close();
      onBytes(value.byteLength);
      c.enqueue(value);
    },
    cancel: (why) => reader.cancel(why),
  });
}

async function load(): Promise<{ extractor: Extractor; meta: Meta }> {
  const [manifest, meta] = await Promise.all([json<Manifest>('/search/model/manifest.json'), json<Meta>('/search/meta.json')]);
  if (manifest.model !== meta.model || manifest.revision !== meta.revision) throw new Error('the search index was built with a different model');

  const modelRoot = `${origin}/search/model/${manifest.model}/`;
  const runtimeRoot = `${origin}/search/runtime/`;
  // the engine's files are kept on the device too; the version in their address asks for them again only when they changed
  const engineVersion = manifest.runtime.map((f) => f.size).join('-');
  const engineUrl = (path: string) => `${runtimeRoot}${path}?v=${engineVersion}`;

  // What is still to download, for the progress bar: files and parts already on this device don't count, nor does
  // transformers.min.js, which the browser imports by itself.
  const cache = typeof caches === 'undefined' ? null : await caches.open(CACHE_NAME).catch(() => null);
  const have = new Set(((await cache?.keys().catch(() => [])) ?? []).map((r) => r.url));
  const sizeLeft = (f: Manifest['files'][number]) => {
    const url = `${modelRoot}${f.path}`;
    if (have.has(url)) return 0;
    let left = f.size;
    for (let i = 0; i < f.parts; i++) if (have.has(partKey(url, i, manifest.revision))) left -= Math.min(manifest.partBytes, f.size - i * manifest.partBytes);
    return left;
  };
  const total =
    manifest.files.reduce((n, f) => n + sizeLeft(f), 0) +
    manifest.runtime.reduce((n, f) => n + (f.path === 'transformers.min.js' || have.has(engineUrl(f.path)) ? 0 : f.size), 0);
  let loaded = 0;
  let last = 0;
  const bump = (n: number) => {
    loaded += n;
    const now = Date.now();
    if (now - last > 150) {
      last = now;
      post({ type: 'progress', loaded: Math.min(loaded, total), total });
    }
  };

  const split = new Map(manifest.files.filter((f) => f.parts > 0).map((f) => [`${modelRoot}${f.path}`, f]));

  // Same-site only: anything else is refused outright, so a misconfiguration can never reach another website.
  const siteFetch = async (input: string | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input), origin);
    if (url.origin !== origin) throw new Error(`Smart search refused to fetch ${url.origin}`);
    const key = `${url.origin}${url.pathname}`;
    const parts = split.get(key);
    if (parts) {
      const stream = joinParts({ url: key, parts: parts.parts, revision: manifest.revision }, cache, bump);
      return new Response(stream, { status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': String(parts.size) } });
    }
    const r = await fetch(url, init);
    if (!r.ok || !r.body || !/\/search\/(model|runtime)\//.test(url.pathname)) return r;
    return new Response(counting(r.body, bump), { status: r.status, statusText: r.statusText, headers: r.headers });
  };

  // transformers.js is a prebuilt module served from this site (not bundled), so load it by URL
  const tf = await import(/* webpackIgnore: true */ `${origin}/search/runtime/transformers.min.js`);
  const env = tf.env;
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  // a site path, not a full URL: transformers.js only looks for "local" files at non-URL paths (siteFetch resolves it)
  env.localModelPath = '/search/model/';
  env.useBrowserCache = true;
  env.cacheKey = CACHE_NAME;
  env.fetch = siteFetch;
  // named one by one, so the library keeps them on this device like the model
  env.backends.onnx.wasm.wasmPaths = { mjs: engineUrl('ort-wasm-simd-threaded.asyncify.mjs'), wasm: engineUrl('ort-wasm-simd-threaded.asyncify.wasm') };
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;

  const extractor = (await tf.pipeline('feature-extraction', manifest.model, { device: 'wasm', dtype: meta.dtype })) as Extractor;
  for (const url of have) if (url.startsWith(runtimeRoot) && !url.endsWith(`?v=${engineVersion}`)) void cache?.delete(url); // an older engine
  // one warm-up run so the first real search is quick
  await extractor(`${meta.queryPrefix}bail`, { pooling: meta.pooling, normalize: meta.normalize });
  return { extractor, meta };
}

function loadSet(set: SearchSet): Promise<VectorSet> {
  let p = sets.get(set);
  if (!p) {
    p = (async () => {
      const [ids, bin] = await Promise.all([
        json<{ ids: string[] }>(`/search/${set}.ids.json`),
        fetch(`${origin}/search/${set}.bin`).then((r) => {
          if (!r.ok) throw new Error(`${set}.bin: ${r.status}`);
          return r.arrayBuffer();
        }),
      ]);
      return decodeVectorSet(bin, ids.ids);
    })();
    p.catch(() => sets.delete(set));
    sets.set(set, p);
  }
  return p;
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'load') {
    ready ??= load();
    ready.then(
      () => post({ type: 'ready' }),
      (err: unknown) => {
        ready = null;
        post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
      },
    );
    return;
  }
  if (m.type === 'search') {
    try {
      if (!ready) throw new Error('not loaded');
      const [{ extractor, meta }, vs] = await Promise.all([ready, loadSet(m.set)]);
      const t0 = performance.now();
      const out = await extractor(meta.queryPrefix + m.text, { pooling: meta.pooling, normalize: meta.normalize });
      const t1 = performance.now();
      const hits: SemanticHit[] = topK(vs, out.data, m.k);
      post({ type: 'result', reqId: m.reqId, hits, embedMs: Math.round(t1 - t0), rankMs: Math.round(performance.now() - t1) });
    } catch (err) {
      post({ type: 'result', reqId: m.reqId, hits: null, error: err instanceof Error ? err.message : String(err) });
    }
  }
};
