/**
 * Smart search on the page side: starts the worker (embed.worker.ts) on first use, reports download progress,
 * and answers "which library items are closest in meaning to this text?". Free and private: the model runs on
 * this device, and only files from this site are ever fetched.
 *
 * On a device without WebAssembly (SIMD), Web Workers or enough memory, or if anything fails to load, the status
 * becomes 'unavailable' and callers simply keep their keyword results.
 */
import { CACHE_NAME, type FromWorker, type SearchSet, type ToWorker } from './protocol';
import type { SemanticHit } from './vectors';
import { withEnglishHint } from '../urduGlossary';

export type { SearchSet, SemanticHit };

export type SmartStatus = 'idle' | 'loading' | 'ready' | 'unavailable';
export interface SmartState {
  status: SmartStatus;
  /** bytes downloaded so far / to download, while loading (0 / 0 when served from the browser cache) */
  loaded: number;
  total: number;
  /** why it is unavailable */
  reason?: 'device' | 'failed';
}

export interface SmartMeta {
  model: string;
  licence: string;
  dims: number;
  /** what the browser downloads once, the first time Smart search is switched on */
  downloadBytes: number;
  sets: Record<SearchSet, { count: number; bytes: number }>;
}

let state: SmartState = { status: 'idle', loaded: 0, total: 0 };
const listeners = new Set<() => void>();
const set = (s: Partial<SmartState>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};

export const getSmartState = () => state;
export function subscribeSmart(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

// A tiny WebAssembly module using a SIMD instruction: the ONNX engine needs SIMD.
const SIMD_PROBE = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];

/** False on browsers or phones that can't run the model well — they keep keyword search. */
export function deviceSupportsSmartSearch(): boolean {
  if (typeof window === 'undefined' || typeof Worker === 'undefined' || typeof WebAssembly !== 'object') return false;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (memory !== undefined && memory < 2) return false;
  try {
    return WebAssembly.validate(new Uint8Array(SIMD_PROBE));
  } catch {
    return false;
  }
}

let metaPromise: Promise<SmartMeta | null> | null = null;
/** The committed index description (public/search/meta.json), or null if it can't be read. */
export function smartMeta(): Promise<SmartMeta | null> {
  metaPromise ??= fetch('/search/meta.json')
    .then((r) => (r.ok ? (r.json() as Promise<SmartMeta>) : null))
    .catch(() => null)
    .then((m) => {
      if (!m) metaPromise = null;
      return m;
    });
  return metaPromise;
}

/** Whether the model was already downloaded on this device (so using it costs no data). */
export async function smartModelCached(): Promise<boolean> {
  if (typeof caches === 'undefined' || !deviceSupportsSmartSearch()) return false;
  try {
    if (!(await caches.has(CACHE_NAME))) return false;
    const keys = await (await caches.open(CACHE_NAME)).keys();
    return keys.some((r) => r.url.includes('/search/model/') && r.url.endsWith('.onnx'));
  } catch {
    return false;
  }
}

let worker: Worker | null = null;
let readyPromise: Promise<boolean> | null = null;
let settleReady: ((ok: boolean) => void) | null = null;
let nextId = 1;
const pending = new Map<number, (hits: SemanticHit[] | null) => void>();

/** Ends the worker, telling everyone who waits for it that there is no answer. */
function stop() {
  pending.forEach((resolve) => resolve(null));
  pending.clear();
  worker?.terminate();
  worker = null;
  readyPromise = null; // a failed or stopped download may be started again; an unsuitable device is not
  settleReady?.(false);
  settleReady = null;
}

function fail(reason: SmartState['reason']) {
  set({ status: 'unavailable', reason });
  stop();
}

/** Stops the one-time download when the switch is turned off. What has already arrived is kept for next time. */
export function cancelSmartSearch(): void {
  if (state.status !== 'loading') return;
  set({ status: 'idle', loaded: 0, total: 0 });
  stop();
}

/**
 * Loads the model (downloading it the first time). Resolves true once searches can run, false if this device
 * can't. Safe to call repeatedly.
 */
export function prepareSmartSearch(): Promise<boolean> {
  if (state.status === 'unavailable' && state.reason === 'device') return Promise.resolve(false);
  if (readyPromise) return readyPromise;
  if (!deviceSupportsSmartSearch()) {
    set({ status: 'unavailable', reason: 'device' });
    return Promise.resolve(false);
  }
  set({ status: 'loading', loaded: 0, total: 0 });
  readyPromise = new Promise<boolean>((resolve) => {
    settleReady = resolve;
    try {
      worker = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      fail('device');
      resolve(false);
      return;
    }
    const mine = worker;
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      if (worker !== mine) return; // stopped meanwhile
      const m = e.data;
      if (m.type === 'progress') set({ loaded: m.loaded, total: m.total });
      else if (m.type === 'ready') {
        set({ status: 'ready' });
        resolve(true);
      } else if (m.type === 'error') {
        console.warn('Smart search unavailable:', m.message);
        fail('failed');
        resolve(false);
      } else if (m.type === 'result') {
        if (m.error) console.warn('Smart search:', m.error);
        pending.get(m.reqId)?.(m.hits);
        pending.delete(m.reqId);
      }
    };
    // e.g. the worker ran out of memory on a small phone
    worker.onerror = (e) => {
      e.preventDefault();
      fail('failed');
      resolve(false);
    };
    worker.postMessage({ type: 'load' } satisfies ToWorker);
  });
  return readyPromise;
}

/** The `k` items of `set` closest in meaning to `text`, best first — or null when Smart search isn't available. */
export async function semanticSearch(set: SearchSet, text: string, k = 100): Promise<SemanticHit[] | null> {
  const q = text.trim();
  if (!q || !(await prepareSmartSearch()) || !worker) return null;
  const reqId = nextId++;
  return new Promise((resolve) => {
    pending.set(reqId, resolve);
    worker!.postMessage({ type: 'search', reqId, set, text: withEnglishHint(q), k } satisfies ToWorker);
  });
}

/**
 * Like semanticSearch, but never starts a download: it runs only when the model is already loaded or already in
 * this browser's cache. For background uses (the assistant, the automatic fallback) the user didn't ask for.
 */
export async function semanticSearchIfReady(set: SearchSet, text: string, k = 100): Promise<SemanticHit[] | null> {
  if (state.status === 'unavailable') return null;
  if (state.status !== 'ready' && state.status !== 'loading' && !(await smartModelCached())) return null;
  return semanticSearch(set, text, k);
}
