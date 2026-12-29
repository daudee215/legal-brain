/**
 * Search inside the judgments' full text, using the word index from scripts/build-fulltext.mjs
 * (public/search/fulltext). Only the index pieces holding the query's words are downloaded (about 20 kB each), so a
 * search costs a few small files, not the 340 MB of judgments; nothing here unlocks or reads a judgment.
 *
 * Every word must appear in a judgment (common words such as "court" are skipped); results are ranked by BM25,
 * which favours judgments where the rarer words come up often. The name of a law or kind of case ("CrPC", "WP")
 * only helps the ranking: many judgments write it in full.
 */
import { decodePostings, isJoined, isLawOrCase, shardOf, textWords } from './fulltextTokens.mjs';

const BASE = '/search/fulltext';

/** `v` 2 and later: "Cr.P.C." is indexed as "crpc". `b` marks the build; every piece of it carries the same mark as `_`. */
export type FullTextDocs = { v: number; b?: string; shards: number; common: string[]; ids: string[]; len: number[] };
export type FullTextHit = { id: string; score: number; counts: Record<string, number> };
export type FullTextResult = {
  hits: FullTextHit[];
  /** The query's words as the index knows them (folded), in query order, without repeats. */
  words: string[];
  /** Words left out because nearly every judgment has them. */
  common: string[];
  /** Words no judgment contains: with any of these there are no hits. */
  missing: string[];
  /** The rarest searched word the text holds as typed (to highlight when a judgment opens), or '' */
  rarest: string;
};

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

let docsPromise: Promise<FullTextDocs> | null = null;
const shardCache = new Map<number, Promise<Record<string, string>>>();

async function getJson<T>(url: string, fetchImpl: Fetcher, init?: RequestInit): Promise<T> {
  const r = await fetchImpl(url, init);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return (await r.json()) as T;
}

export function loadFullTextDocs(fetchImpl: Fetcher = fetch, init?: RequestInit): Promise<FullTextDocs> {
  if (!docsPromise) {
    docsPromise = getJson<FullTextDocs>(`${BASE}/docs.json`, fetchImpl, init).catch((e) => {
      docsPromise = null;
      throw e;
    });
  }
  return docsPromise;
}

/** The index was rebuilt after this tab read its list of judgments: the numbers in the new pieces mean other judgments. */
class ChangedIndexError extends Error {}

function loadShard(n: number, build: string | undefined, fetchImpl: Fetcher) {
  let p = shardCache.get(n);
  if (!p) {
    // each build's pieces have their own address, so the browser never hands back an older one
    p = getJson<Record<string, string>>(`${BASE}/${n}.json${build ? `?b=${build}` : ''}`, fetchImpl).catch((e) => {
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
export async function searchFullText(q: string, { allow, fetchImpl = fetch }: { allow?: Set<string>; fetchImpl?: Fetcher } = {}): Promise<FullTextResult> {
  try {
    return await searchOnce(q, allow, fetchImpl);
  } catch (e) {
    if (!(e instanceof ChangedIndexError)) throw e;
    resetFullTextCache();
    await loadFullTextDocs(fetchImpl, { cache: 'reload' });
    return searchOnce(q, allow, fetchImpl);
  }
}

async function searchOnce(q: string, allow: Set<string> | undefined, fetchImpl: Fetcher): Promise<FullTextResult> {
  const docs = await loadFullTextDocs(fetchImpl);
  const all = queryWords(q);
  const commonSet = new Set(docs.common);
  const common = all.filter((w) => commonSet.has(w));
  const known = all.filter((w) => !commonSet.has(w));
  const notLaw = known.filter((w) => !isLawOrCase(w));
  // an index before v2 holds "FIR" but not "F.I.R." as a word, so typed with its dots it can't be required
  const typed = new Set(q.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const plain = docs.v >= 2 ? notLaw : notLaw.filter((w) => !isJoined(w) || typed.has(w));
  /** the words a judgment must have, and those that only help its rank (an index before v2 does not hold "Cr.P.C." as a word) */
  const words = [plain, notLaw, known].find((l) => l.length) ?? [];
  const helping = plain.length && docs.v >= 2 ? known.filter(isLawOrCase) : [];
  const empty: FullTextResult = { hits: [], words: all, common, missing: [], rarest: '' };
  if (!words.length) return empty;

  const listOf = async (w: string) => {
    const shard = await loadShard(shardOf(w, docs.shards), docs.b, fetchImpl);
    if (shard._ !== docs.b) throw new ChangedIndexError();
    return shard[w] ? decodePostings(fromBase64(shard[w])) : [];
  };
  const lists = await Promise.all([...words, ...helping].map(listOf));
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
  const order = words.map((_, i) => i).sort((a, b) => maps[a].size - maps[b].size);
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
      const tf = m.get(doc);
      if (!tf) return;
      counts[words[i] ?? helping[i - words.length]] = tf;
      score += (idf[i] * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * docs.len[doc]) / avg));
    });
    hits.push({ id, score, counts });
  }
  hits.sort((p, q2) => q2.score - p.score || (p.id < q2.id ? -1 : 1));
  const rarest = order.map((i) => words[i]).find((w) => !isJoined(w)) ?? '';
  return { hits, words: all, common, missing: [], rarest };
}
