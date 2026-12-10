// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { decodePostings, encodePostings, foldWord, shardOf, textWords } from '../../src/lib/fulltextTokens.mjs';
import { resetFullTextCache, searchFullText } from '../../src/lib/fulltext';

describe('full-text words', () => {
  it('lower-cases, drops common English words and folds plurals', () => {
    expect(textWords('The Appeals of the PARTIES under Section 497, Cr.P.C.')).toEqual(['appeal', 'party', 'section', '497', 'cr', 'p', 'c'].filter((w) => w.length > 1));
    expect(foldWord('process')).toBe('process');
    expect(foldWord('status')).toBe('status');
    expect(foldWord('bus')).toBe('bus');
    expect(textWords('Talb-e-Muwathibat')).toEqual(['talb', 'muwathibat']);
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

  it('keeps to the page filters', async () => {
    const r = await searchFullText('bail', { fetchImpl, allow: new Set(['sc-4', 'shc-3']) });
    expect(r.hits.map((h) => h.id)).toEqual(['sc-4']);
  });
});
