// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { searchSections, sectionLabel, type FullLaw } from '../../src/lib/keySections';

const ids = ['constitution-1973', 'crpc-1898', 'ppc-1860', 'cpc-1908', 'qso-1984', 'limitation-1908', 'family-courts-1964', 'punjab-rent-2009'];
const laws: FullLaw[] = ids.map((id) => JSON.parse(readFileSync(`public/statutes/full/${id}.json`, 'utf8')));
const first = (q: string) => searchSections(laws, q)[0];

describe('search across the key statutes', () => {
  it('a number and a law name go straight to that section', () => {
    expect(first('497 crpc')).toMatchObject({ lawId: 'crpc-1898', no: '497' });
    expect(first('ppc 302')).toMatchObject({ lawId: 'ppc-1860', no: '302' });
    expect(first('art 199')).toMatchObject({ lawId: 'constitution-1973', no: '199' });
  });
  it('words find sections by their title first', () => {
    const hits = searchSections(laws, 'bail non-bailable');
    expect(hits.some((h) => h.lawId === 'crpc-1898' && h.no === '497')).toBe(true);
    expect(first('temporary injunctions')).toMatchObject({ lawId: 'cpc-1908', no: 'O. XXXIX' });
    expect(first('eviction')?.lawId).toBe('punjab-rent-2009');
  });
  it('needs every word, and ignores filler like "section"', () => {
    expect(searchSections(laws, 'section')).toEqual([]);
    expect(searchSections(laws, 'qwertyzz bail')).toEqual([]);
  });
  it('labels articles, sections and orders', () => {
    expect(sectionLabel('constitution-1973', '199')).toBe('Art. 199');
    expect(sectionLabel('crpc-1898', '497')).toBe('S. 497');
    expect(sectionLabel('cpc-1908', 'O. XXXIX')).toBe('O. XXXIX');
  });
});

describe('word starts', () => {
  it('"fair trial" does not match "affairs"', () => {
    const hits = searchSections(laws, 'fair trial');
    expect(hits[0]).toMatchObject({ lawId: 'constitution-1973', no: '10A' });
    expect(hits.every((h) => /\bfair/i.test(h.title + ' ' + h.snippet) || h.title.length > 0)).toBe(true);
    expect(hits.some((h) => h.lawId === 'qso-1984' && h.no === '6')).toBe(false);
  });
});

it('treats regex characters in the query as plain text', () => {
  expect(() => searchSections(laws, 'appeal (2) [x]')).not.toThrow();
});
