// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { decodePostings, encodePostings, foldWord, shardOf, textWords } from '../../src/lib/fulltextTokens.mjs';
import { loadFullTextDocs, resetFullTextCache, searchFullText } from '../../src/lib/fulltext';

describe('full-text words', () => {
  it('lower-cases, drops common English words and folds plurals', () => {
    expect(textWords('The Appeals of the PARTIES under Section 497, Cr.P.C.')).toEqual(['appeal', 'party', 'section', '497', 'crpc']);
    expect(foldWord('process')).toBe('process');
    expect(foldWord('status')).toBe('status');
    expect(foldWord('bus')).toBe('bus');
    expect(textWords('Talb-e-Muwathibat')).toEqual(['talb', 'muwathibat']);
  });

  it('reads a law abbreviation as one word, with or without its dots and spaces', () => {
    for (const s of ['CrPC', 'Cr.P.C.', 'Cr.PC', 'Cr. P. C']) expect(textWords(`497 ${s}`)).toEqual(['497', 'crpc']);
    expect(textWords('302 P.P.C., 12(2) C. P. C. and F.I.R. No. 7')).toEqual(['302', 'ppc', '12', '2', 'cpc', 'fir', '7']);
    expect(textWords('W.P.No.4153/2026')).toEqual(textWords('WP No 4153/2026'));
    expect(textWords('2007 S C M R 12, 2010 P.Cr.L.J 5')).toEqual(['2007', 'scmr', '12', '2010', 'pcrlj', '5']);
    expect(textWords('A.R. Cornelius, J.')).toEqual(['cornelius']); // a person's initials are not joined
    expect(textWords('section 7 A.T.A.')).toEqual(textWords('section 7 ATA'));
    expect(textWords('granted at a late stage')).not.toContain('ata');
  });

  it('keeps numbers up to six digits', () => {
    expect(textWords('9-C 1234567 22')).toEqual(['9', '22']);
  });

  it('round-trips postings', () => {
    const pairs = [0, 1, 5, 300, 70000, 2, 70001, 99999];
    expect(decodePostings(encodePostings(pairs))).toEqual([0, 1, 5, 300, 70000, 2, 70001, 0xffff]);
    expect(shardOf('bail', 512)).toBe(shardOf('bail', 512));
    expect(shardOf('bail', 512)).toBeLessThan(512);
  });
});

describe('searching the index', () => {
  // Four judgments; "court" is in all of them, so the builder listed it as common.
  const texts: Record<string, string> = {
    'lhc-1': 'bail bail bail refused under section 497',
    'lhc-2': 'bail granted section 497 and 498',
    'shc-3': 'khula decree family court',
    'sc-4': 'bail in a murder case',
  };
  const ids = Object.keys(texts);
  const SHARDS = 4;
  const shards: Record<string, string>[] = Array.from({ length: SHARDS }, () => ({}));
  const post = new Map<string, number[]>();
  ids.forEach((id, doc) => {
    const counts = new Map<string, number>();
    for (const w of textWords(texts[id])) counts.set(w, (counts.get(w) ?? 0) + 1);
    for (const [w, n] of counts) post.set(w, [...(post.get(w) ?? []), doc, n]);
  });
  for (const [w, p] of post) shards[shardOf(w, SHARDS)][w] = Buffer.from(encodePostings(p)).toString('base64');
  const files: Record<string, unknown> = {
    '/search/fulltext/docs.json': { v: 1, shards: SHARDS, common: ['court'], ids, len: ids.map((id) => textWords(texts[id]).length) },
  };
  shards.forEach((s, n) => (files[`/search/fulltext/${n}.json`] = s));
  const fetched: string[] = [];
  const fetchImpl = async (url: string) => {
    fetched.push(url);
    return url in files ? new Response(JSON.stringify(files[url])) : new Response('', { status: 404 });
  };

  beforeEach(() => {
    resetFullTextCache();
    fetched.length = 0;
  });

  it('needs every word, ranks the judgment that says it most first', async () => {
    const r = await searchFullText('Bail 497', { fetchImpl });
    expect(r.hits.map((h) => h.id)).toEqual(['lhc-1', 'lhc-2']);
    expect(r.hits[0].counts).toEqual({ bail: 3, '497': 1 });
    expect(r.rarest).toBe('497');
  });

  it('downloads only the pieces holding the words', async () => {
    await searchFullText('khula', { fetchImpl });
    expect(fetched).toEqual(['/search/fulltext/docs.json', `/search/fulltext/${shardOf('khula', SHARDS)}.json`]);
  });

  it('skips words nearly every judgment has, and says which', async () => {
    const r = await searchFullText('court khula', { fetchImpl });
    expect(r.hits.map((h) => h.id)).toEqual(['shc-3']);
    expect(r.common).toEqual(['court']);
  });

  it('reports a word no judgment contains', async () => {
    const r = await searchFullText('bail zzzq', { fetchImpl });
    expect(r.hits).toEqual([]);
    expect(r.missing).toEqual(['zzzq']);
  });

  it('gives every judgment that matches, not only the first 500', async () => {
    const many = Array.from({ length: 700 }, (_, n) => `lhc-${n}`);
    const word = (w: string, p: number[]) => ({ [shardOf(w, 1)]: { [w]: Buffer.from(encodePostings(p)).toString('base64') } })[0];
    const big: Record<string, unknown> = { '/search/fulltext/docs.json': { v: 1, shards: 1, common: [], ids: many, len: many.map(() => 10) }, '/search/fulltext/0.json': word('delay', many.flatMap((_, n) => [n, 1])) };
    const r = await searchFullText('delay', { fetchImpl: async (url) => new Response(JSON.stringify(big[url])) });
    expect(r.hits).toHaveLength(700);
  });

  it('keeps to the page filters', async () => {
    const r = await searchFullText('bail', { fetchImpl, allow: new Set(['sc-4', 'shc-3']) });
    expect(r.hits.map((h) => h.id)).toEqual(['sc-4']);
  });
});

describe('law abbreviations, and an index that changes under an open tab', () => {
  const build = (texts: Record<string, string>, more: Record<string, unknown> = {}, words = textWords) => {
    const ids = Object.keys(texts);
    const shard: Record<string, string> = {};
    const post = new Map<string, number[]>();
    ids.forEach((id, doc) => {
      const counts = new Map<string, number>();
      for (const w of words(texts[id])) counts.set(w, (counts.get(w) ?? 0) + 1);
      for (const [w, n] of counts) post.set(w, [...(post.get(w) ?? []), doc, n]);
    });
    for (const [w, p] of post) shard[w] = Buffer.from(encodePostings(p)).toString('base64');
    return { docs: { v: 1, shards: 1, common: [], ids, len: ids.map((id) => words(texts[id]).length), ...more }, shard: more.b ? { _: more.b, ...shard } : shard };
  };
  const texts = { 'lhc-1': 'bail under section 497 Cr.P.C.', 'lhc-2': 'bail under section 497 of the Code of Criminal Procedure', 'lhc-3': 'CrPC 154' };
  /** how the committed index was cut: dots split a word, and one-letter pieces were dropped */
  const oldWords = (t: string) => (t.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 || /\d/.test(w));
  const serve = (one: () => { docs: unknown; shard: unknown }) => async (url: string) => new Response(JSON.stringify(url.includes('docs.json') ? one().docs : one().shard));
  beforeEach(() => resetFullTextCache());

  it.each([
    ['the index as committed', build(texts, {}, oldWords)],
    ['an index built with the joined words', build(texts, { v: 2, b: 'aaa' })],
  ])('"497 CrPC" and "497 Cr.P.C." find the same judgments, also those that write the law in full: %s', async (_name, index) => {
    for (const q of ['497 CrPC', '497 Cr.P.C.']) {
      const r = await searchFullText(q, { fetchImpl: serve(() => index) });
      expect(r.hits.map((h) => h.id).sort()).toEqual(['lhc-1', 'lhc-2']);
      expect(r.rarest).toBe('497'); // never "crpc", which the judgment may write with dots
    }
  });

  it('the index as committed holds "FIR" but not "F.I.R.": typed with dots, it does not hide the judgments that write it so', async () => {
    const index = build({ 'lhc-1': 'delay in F.I.R. is fatal', 'lhc-2': 'delay in FIR is fatal', 'lhc-3': 'delay in filing' }, {}, oldWords);
    const ids = async (q: string) => (await searchFullText(q, { fetchImpl: serve(() => index) })).hits.map((h) => h.id).sort();
    expect(await ids('delay in F.I.R.')).toEqual(['lhc-1', 'lhc-2', 'lhc-3']);
    expect(await ids('delay FIR')).toEqual(['lhc-2']);
    expect(await ids('F.I.R.')).toEqual(['lhc-2']); // nothing else to go by
    const rebuilt = build({ 'lhc-1': 'delay in F.I.R. is fatal', 'lhc-2': 'delay in FIR is fatal', 'lhc-3': 'delay in filing' }, { v: 2, b: 'aaa' });
    resetFullTextCache();
    expect((await searchFullText('delay in F.I.R.', { fetchImpl: serve(() => rebuilt) })).hits.map((h) => h.id).sort()).toEqual(['lhc-1', 'lhc-2']);
  });

  it('a judgment that names the law ranks above one that does not', async () => {
    const index = build({ 'lhc-1': 'section 109 of a rent law', 'lhc-2': 'section 109 P.P.C. of it' }, { v: 2, b: 'aaa' });
    expect((await searchFullText('109 PPC', { fetchImpl: serve(() => index) })).hits.map((h) => h.id)).toEqual(['lhc-2', 'lhc-1']);
  });

  it('starts again when the index was replaced after the tab read its list of judgments', async () => {
    const before = build({ 'lhc-1': 'bail', 'lhc-3': 'khula' }, { v: 2, b: 'aaa' });
    const after = build({ 'lhc-1': 'bail', 'lhc-2': 'rent', 'lhc-3': 'khula' }, { v: 2, b: 'bbb' });
    let live = before;
    const asked: string[] = [];
    const answer = serve(() => live);
    const fetchImpl = (url: string) => {
      asked.push(url);
      return answer(url);
    };
    await loadFullTextDocs(fetchImpl);
    live = after;
    expect((await searchFullText('khula', { fetchImpl })).hits.map((h) => h.id)).toEqual(['lhc-3']);
    expect(asked.at(-1)).toBe('/search/fulltext/0.json?b=bbb'); // each build's pieces have their own address
  });

  it('shows no text results when the list and the pieces never agree', async () => {
    const a = build({ 'lhc-1': 'khula' }, { v: 2, b: 'aaa' });
    const b = build({ 'lhc-1': 'khula' }, { v: 2, b: 'bbb' });
    await expect(searchFullText('khula', { fetchImpl: serve(() => ({ docs: a.docs, shard: b.shard })) })).rejects.toThrow();
  });
});
