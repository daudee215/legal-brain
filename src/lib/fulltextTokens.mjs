/**
 * Words for the judgment full-text index. Shared by the index builder (scripts/build-fulltext.mjs) and the app's
 * search (src/lib/fulltext.ts), so a query is cut into exactly the words the index was built from.
 *
 * Lower case, accents dropped, letters and digits only; very common English words left out; a light plural
 * folding ("appeals" → "appeal", "parties" → "party") so a search finds both forms.
 */

const STOP = new Set(
  (
    'the of and to in a an is was for by on with be as it this that which has have had are were not or at from his her he ' +
    'she they them their its said been also any all such would may shall will should could into upon there these those ' +
    'than then so but if no nor do does did being who whom whose what when where while about after before under over ' +
    'other only same some more most very can him our we us you your i me my mr ms dated vide etc'
  ).split(' '),
);

/** The law a section belongs to, or the kind of case. A judgment may write these in full, or not at all. */
const LAW_OR_CASE = ['cr.p.c', 'p.p.c', 'c.p.c', 'q.s.o', 'c.n.s.a', 'a.t.a', 'w.p', 'c.p', 'i.c.a', 'r.f.a', 'f.a.o', 'c.m.a'];
/** Other abbreviations courts write both with and without the dots: the FIR, the SHO and the law reports. */
const OTHER = ['f.i.r', 's.h.o', 's.c.m.r', 'p.l.d', 'y.l.r', 'm.l.d', 'c.l.c', 'p.l.j', 'p.cr.l.j'];
const bare = (a) => a.replace(/\./g, '');
const LAW_OR_CASE_WORDS = new Set(LAW_OR_CASE.map(bare));
const JOINED_WORDS = new Set([...LAW_OR_CASE, ...OTHER].map(bare));
/** Any spelling of one of these ("Cr.P.C.", "Cr. PC", "C P C"), longest first. A known list, so people's initials are left alone. */
const ABBREVIATION = new RegExp(
  `(^|[^a-z0-9])(${[...LAW_OR_CASE, ...OTHER]
    .sort((a, b) => b.length - a.length)
    // before an "a" a space alone does not join: "at a" is not the ATA
    .map((a) => a.replace(/\.(.)/g, (_, next) => `${next === 'a' ? '(?:\\.\\s?)?' : '[.\\s]{0,2}'}${next}`))
    .join('|')})(?![a-z0-9])`,
  'g',
);

/** "crpc", "wp": names the law or the kind of case, so a search must not leave out a judgment that lacks it. */
export const isLawOrCase = (w) => LAW_OR_CASE_WORDS.has(w);
/** "crpc", "scmr": the judgment may write it with dots, so it can't be looked up in the text as it stands. */
export const isJoined = (w) => JOINED_WORDS.has(w);

/** "appeals" → "appeal", "parties" → "party"; numbers and short words are left alone. */
export function foldWord(w) {
  if (/^\d/.test(w) || w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('s') && !/(ss|us|is|ous)$/.test(w)) return w.slice(0, -1);
  return w;
}

/**
 * Index words of a text, in order, repeats kept. "Cr.P.C." and "CrPC" are one word.
 * @param {string} text
 * @returns {string[]}
 */
export function textWords(text) {
  const raw =
    String(text)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(ABBREVIATION, (_, before, a) => before + a.replace(/[^a-z]/g, ''))
      .match(/[a-z0-9]+/g) ?? [];
  const out = [];
  for (const w of raw) {
    if (w.length > 30) continue;
    if (/^\d+$/.test(w) ? w.length > 6 : w.length < 2 || STOP.has(w)) continue;
    out.push(foldWord(w));
  }
  return out;
}

/** The shard file a word lives in (FNV-1a hash), 0 … shards-1. */
export function shardOf(word, shards) {
  let h = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % shards;
}

/** Postings as bytes: for each judgment, the gap from the previous judgment number then the count, both as varints. */
export function encodePostings(pairs) {
  const bytes = [];
  const put = (n) => {
    while (n >= 0x80) {
      bytes.push((n & 0x7f) | 0x80);
      n >>>= 7;
    }
    bytes.push(n);
  };
  let prev = -1;
  for (let i = 0; i < pairs.length; i += 2) {
    put(pairs[i] - prev - 1);
    put(Math.min(pairs[i + 1], 0xffff));
    prev = pairs[i];
  }
  return Uint8Array.from(bytes);
}

/** The inverse of encodePostings: [doc, count, doc, count, …]. */
export function decodePostings(bytes) {
  const out = [];
  let i = 0;
  let prev = -1;
  const get = () => {
    let n = 0;
    let shift = 0;
    for (;;) {
      const b = bytes[i++];
      n |= (b & 0x7f) << shift;
      if (b < 0x80) return n >>> 0;
      shift += 7;
    }
  };
  while (i < bytes.length) {
    const doc = prev + 1 + get();
    out.push(doc, get());
    prev = doc;
  }
  return out;
}
