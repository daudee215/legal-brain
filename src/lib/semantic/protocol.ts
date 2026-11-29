/** Messages between the page and the Smart search worker (embed.worker.ts). */
import type { SemanticHit } from './vectors';

/** The indexes in public/search/: judgments, the official statute index, and our statute section summaries. */
export type SearchSet = 'caselaw' | 'statutes' | 'sections';

/** Cache API bucket the model is kept in after its one-time download (public/sw.js leaves it alone). */
export const CACHE_NAME = 'wakeel-smart-search';

export type ToWorker = { type: 'load' } | { type: 'search'; reqId: number; set: SearchSet; text: string; k: number };

export type FromWorker =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'result'; reqId: number; hits: SemanticHit[] | null; error?: string; embedMs?: number; rankMs?: number };
