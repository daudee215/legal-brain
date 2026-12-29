/**
 * The maths of Smart search, shared by the build script's output format, the search worker and the tests.
 *
 * Each library item has one embedding (a unit-length vector from the sentence-embedding model). To keep the
 * committed index small every vector is stored as 8-bit integers plus one float scale:
 *   v ≈ scale × q,  q[i] = round(v[i] / scale) ∈ [-127, 127],  scale = max|v[i]| / 127
 * Scoring a query is then a dot product (≈ cosine similarity, since the vectors are unit length).
 *
 * File layout of `public/search/<set>.bin` (little-endian):
 *   "WPV1" | uint32 count | uint32 dims | float32 scale × count | int8 vector × count × dims
 * The matching `<set>.ids.json` lists the item ids in the same order.
 */

export const MAGIC = 'WPV1';
const HEADER_BYTES = 12;

export interface VectorSet {
  ids: string[];
  dims: number;
  scales: Float32Array;
  /** count × dims, row after row */
  data: Int8Array;
}

export interface SemanticHit {
  id: string;
  /** ≈ cosine similarity to the query, higher is closer */
  score: number;
}

/** 8-bit version of one vector. */
export function quantize(v: ArrayLike<number>): { q: Int8Array; scale: number } {
  let max = 0;
  for (let i = 0; i < v.length; i++) max = Math.max(max, Math.abs(v[i]));
  const scale = max > 0 ? max / 127 : 1;
  const q = new Int8Array(v.length);
  for (let i = 0; i < v.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round(v[i] / scale)));
  return { q, scale };
}

export function dequantize(q: Int8Array, scale: number): Float32Array {
  const out = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) out[i] = q[i] * scale;
  return out;
}

/** Scales a vector to unit length (left as is when it is all zeros). */
export function normalize(v: ArrayLike<number>): Float32Array {
  let n = 0;
  for (let i = 0; i < v.length; i++) n += v[i] * v[i];
  n = Math.sqrt(n);
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = n ? v[i] / n : 0;
  return out;
}

/** Packs quantised vectors into the `.bin` layout above. */
export function encodeVectorSet(vectors: ArrayLike<number>[], dims: number): Uint8Array {
  const count = vectors.length;
  const buf = new ArrayBuffer(HEADER_BYTES + count * 4 + count * dims);
  const view = new DataView(buf);
  for (let i = 0; i < 4; i++) view.setUint8(i, MAGIC.charCodeAt(i));
  view.setUint32(4, count, true);
  view.setUint32(8, dims, true);
  const data = new Int8Array(buf, HEADER_BYTES + count * 4, count * dims);
  vectors.forEach((v, i) => {
    if (v.length !== dims) throw new Error(`vector ${i} has ${v.length} dimensions, expected ${dims}`);
    const { q, scale } = quantize(v);
    view.setFloat32(HEADER_BYTES + i * 4, scale, true);
    data.set(q, i * dims);
  });
  return new Uint8Array(buf);
}

/** Reads a `.bin` file back; `ids` must be the matching `.ids.json` list. */
export function decodeVectorSet(bytes: ArrayBuffer, ids: string[]): VectorSet {
  const view = new DataView(bytes);
  const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (magic !== MAGIC) throw new Error('not a Smart search vector file');
  const count = view.getUint32(4, true);
  const dims = view.getUint32(8, true);
  if (count !== ids.length) throw new Error(`vector file has ${count} items but ${ids.length} ids`);
  if (bytes.byteLength !== HEADER_BYTES + count * 4 + count * dims) throw new Error('vector file is truncated');
  const scales = new Float32Array(count);
  for (let i = 0; i < count; i++) scales[i] = view.getFloat32(HEADER_BYTES + i * 4, true);
  return { ids, dims, scales, data: new Int8Array(bytes, HEADER_BYTES + count * 4, count * dims) };
}

/** Similarity of the query to every item in the set. */
export function scoreAll(set: VectorSet, query: ArrayLike<number>): Float32Array {
  const { dims, data, scales } = set;
  if (query.length !== dims) throw new Error(`query has ${query.length} dimensions, the index ${dims}`);
  const out = new Float32Array(set.ids.length);
  for (let i = 0, off = 0; i < out.length; i++, off += dims) {
    let s = 0;
    for (let d = 0; d < dims; d++) s += data[off + d] * query[d];
    out[i] = s * scales[i];
  }
  return out;
}

/** The `k` closest items, best first (ties keep index order). */
export function topK(set: VectorSet, query: ArrayLike<number>, k: number, keep?: (id: string) => boolean): SemanticHit[] {
  const scores = scoreAll(set, query);
  const order: number[] = [];
  for (let i = 0; i < scores.length; i++) if (!keep || keep(set.ids[i])) order.push(i);
  order.sort((a, b) => scores[b] - scores[a] || a - b);
  return order.slice(0, Math.max(0, k)).map((i) => ({ id: set.ids[i], score: scores[i] }));
}

/**
 * Reciprocal-rank fusion: merges several best-first id lists (e.g. meaning and keyword matches) into one.
 * An id high on any list ranks high; one on several lists ranks higher still. Best first.
 */
export function fuseRanks(lists: string[][], k = 60): string[] {
  const score = new Map<string, number>();
  const first = new Map<string, number>();
  let seen = 0;
  for (const list of lists) {
    list.forEach((id, rank) => {
      score.set(id, (score.get(id) ?? 0) + 1 / (k + rank + 1));
      if (!first.has(id)) first.set(id, seen++);
    });
  }
  return [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)! || first.get(a)! - first.get(b)!);
}

/**
 * The list Smart search shows: the best of both rankings first (`top` of each), then every other word match in its
 * own order, so switching Smart search on never hides a judgment or law that the words find.
 */
export function blendResults(byMeaning: string[], byWords: string[], top: number): string[] {
  const best = fuseRanks([byMeaning.slice(0, top), byWords.slice(0, top)]);
  const shown = new Set(best);
  return [...best, ...byWords.filter((id) => !shown.has(id))];
}
