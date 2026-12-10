/**
 * Search inside the judgments' full text, using the word index from scripts/build-fulltext.mjs
 * (public/search/fulltext). Only the index pieces holding the query's words are downloaded (about 20 kB each), so a
 * search costs a few small files, not the 340 MB of judgments; nothing here unlocks or reads a judgment.
 *
 * Every word must appear in a judgment (common words such as "court" are skipped); results are ranked by BM25,
 * which favours judgments where the rarer words come up often.
 */
import { decodePostings, shardOf, textWords } from './fulltextTokens.mjs';

const BASE = '/search/fulltext';

export type FullTextDocs = { v: number; shards: number; common: string[]; ids: string[]; len: number[] };
export type FullTextHit = { id: string; score: number; counts: Record<string, number> };
export type FullTextResult = {
  hits: FullTextHit[];
  /** The query's words as the index knows them (folded), in query order, without repeats. */
  words: string[];
  /** Words left out because nearly every judgment has them. */
  common: string[];
  /** Words no judgment contains: with any of these there are no hits. */
  missing: string[];
  /** The rarest searched word (to highlight when a judgment opens), or '' */
  rarest: string;
};

type Fetcher = (url: string) => Promise<Response>;

let docsPromise: Promise<FullTextDocs> | null = null;
const shardCache = new Map<number, Promise<Record<string, string>>>();

async function getJson<T>(url: string, fetchImpl: Fetcher): Promise<T> {
  const r = await fetchImpl(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return (await r.json()) as T;
}

export function loadFullTextDocs(fetchImpl: Fetcher = fetch): Promise<FullTextDocs> {
  if (!docsPromise) {
    docsPromise = getJson<FullTextDocs>(`${BASE}/docs.json`, fetchImpl).catch((e) => {
      docsPromise = null;
      throw e;
    });
  }
  return docsPromise;
}

function loadShard(n: number, fetchImpl: Fetcher) {
  let p = shardCache.get(n);
  if (!p) {
    p = getJson<Record<string, string>>(`${BASE}/${n}.json`, fetchImpl).catch((e) => {
      shardCache.delete(n);
      throw e;
    });
    shardCache.set(n, p);
  }
  return p;
}

function fromBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Forget downloaded index pieces (tests). */
export function resetFullTextCache() {
  docsPromise = null;
  shardCache.clear();
}

/** The query's index words, without repeats. */
export const queryWords = (q: string) => [...new Set(textWords(q))];

/**
 * Judgments containing every word of `q`, best first.
 * @param allow only judgments with these ids (the page's court / year / subject / statute filters); all when omitted
 */
export async function searchFullText(q: string, { allow, limit = 500, fetchImpl = fetch }: { allow?: Set<string>; limit?: number; fetchImpl?: Fetcher } = {}): Promise<FullTextResult> {
  const docs = await loadFullTextDocs(fetchImpl);
  const all = queryWords(q);
  const commonSet = new Set(docs.common);
  const common = all.filter((w) => commonSet.has(w));
  const words = all.filter((w) => !commonSet.has(w));
  const empty: FullTextResult = { hits: [], words: all, common, missing: [], rarest: '' };
  if (!words.length) return empty;

  const lists = await Promise.all(
    words.map(async (w) => {
      const shard = await loadShard(shardOf(w, docs.shards), fetchImpl);
      return shard[w] ? decodePostings(fromBase64(shard[w])) : [];
    }),
  );
  const missing = words.filter((_, i) => lists[i].length === 0);
  if (missing.length) return { ...empty, missing };

  // Walk the shortest list and look the others up.
  const N = docs.ids.length;
  const avg = docs.len.reduce((a, b) => a + b, 0) / Math.max(1, N);
  const maps = lists.map((l) => {
    const m = new Map<number, number>();
    for (let i = 0; i < l.length; i += 2) m.set(l[i], l[i + 1]);
    return m;
  });
  const idf = lists.map((l) => {
    const df = l.length / 2;
    return Math.log(1 + (N - df + 0.5) / (df + 0.5));
  });
  const order = maps.map((m, i) => i).sort((a, b) => maps[a].size - maps[b].size);
  const k1 = 1.2;
  const b = 0.75;
  const hits: FullTextHit[] = [];
  for (const [doc] of maps[order[0]]) {
    const id = docs.ids[doc];
    if (allow && !allow.has(id)) continue;
    if (!order.every((i) => maps[i].has(doc))) continue;
    let score = 0;
    const counts: Record<string, number> = {};
    maps.forEach((m, i) => {
      const tf = m.get(doc)!;
      counts[words[i]] = tf;
      score += (idf[i] * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * docs.len[doc]) / avg));
    });
    hits.push({ id, score, counts });
  }
  hits.sort((p, q2) => q2.score - p.score || (p.id < q2.id ? -1 : 1));
  const rarest = words[order[0]];
  return { hits: hits.slice(0, limit), words: all, common, missing: [], rarest };
}
