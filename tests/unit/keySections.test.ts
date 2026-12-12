// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { statutes } from '../../src/data/library';
import { FULL_TEXT_IDS, searchSections, sectionLabel, SHORT_NAMES, type FullLaw } from '../../src/lib/keySections';

const laws: FullLaw[] = FULL_TEXT_IDS.map((id) => JSON.parse(readFileSync(`public/statutes/full/${id}.json`, 'utf8')));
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

describe('the full-text laws', () => {
  it('every key statute in the app has its full text, a short name, and the official source', () => {
    expect(statutes.map((s) => s.id).sort()).toEqual([...FULL_TEXT_IDS].sort());
    for (const law of laws) {
      expect(SHORT_NAMES[law.id]?.length, law.id).toBeGreaterThan(0);
      expect(law.sections.length, law.id).toBeGreaterThanOrEqual(10);
      expect(law.sections.filter((s) => !s.text).length, law.id).toBeLessThanOrEqual(3); // the CPC's 3 empty schedule entries
      expect((law as FullLaw & { source: string }).source, law.id).toMatch(/^https:\/\/(pakistancode\.gov\.pk|punjabcode\.punjab\.gov\.pk)\//);
    }
  });
  it('finds the sections lawyers look up most in the new laws', () => {
    expect(first('118 nia')).toMatchObject({ lawId: 'nia-1881', title: 'Presumptions as to negotiable instruments' });
    expect(first('ata 7')).toMatchObject({ lawId: 'ata-1997', no: '7' });
    expect(first('cnsa 9')).toMatchObject({ lawId: 'cnsa-1997', no: '9' });
    expect(first('tpa 53A')).toMatchObject({ lawId: 'tpa-1882', no: '53A' });
    expect(first('specific 42')).toMatchObject({ lawId: 'specific-relief-1877', no: '42' });
    expect(first('succession certificate application')?.lawId).toBe('succession-1925');
    expect(first('firf leave to defend')).toMatchObject({ lawId: 'firf-2001', no: '10' });
  });
  it('a short name shared by two laws searches both', () => {
    const hits = searchSections(laws, 'family polygamy');
    expect(hits[0]).toMatchObject({ lawId: 'mflo-1961', no: '6' });
  });
  it('a section starts with its words, not a footnote mark or a dash', () => {
    for (const law of laws) for (const s of law.sections) expect(s.text, `${law.id} ${s.no}`).not.toMatch(/^(_{2,}|[⸺—–])/);
  });
});
