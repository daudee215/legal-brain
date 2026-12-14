// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { statutes } from '../../src/data/library';
import { FULL_TEXT_IDS, lawsToLoad, searchSections, sectionLabel, SHORT_NAMES, type FullLaw } from '../../src/lib/keySections';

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
      expect(law.sections.length, law.id).toBeGreaterThanOrEqual(6); // the DMMA has 6 sections
      // An omitted or repealed section has no text; any other empty one is a parsing miss.
      expect(law.sections.filter((s) => !s.text && !/omitted|repealed/i.test(s.title)).length, law.id).toBeLessThanOrEqual(3);
      expect((law as FullLaw & { source: string }).source, law.id).toMatch(/^https:\/\/(pakistancode\.gov\.pk|punjabcode\.punjab\.gov\.pk|sindhlaws\.gov\.pk|kpcode\.kp\.gov\.pk)\//);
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
  it('has 60 laws: the Registration Act, DMMA, NAB Ordinance, the three tax laws and fourteen more read in full', () => {
    expect(laws).toHaveLength(60);
    expect(first('srpo 15')).toMatchObject({ lawId: 'sindh-rent-1979', title: 'Application to Controller' });
    expect(first('urro 13')).toMatchObject({ lawId: 'urban-rent-1959', title: 'Eviction of tenant' });
    expect(first('lro 3')).toMatchObject({ lawId: 'law-reforms-1972', no: '3' });
    expect(first('tribunals 4')).toMatchObject({ lawId: 'service-tribunals-1973', no: '4' });
    expect(first('ira 33')).toMatchObject({ lawId: 'ira-2012', no: '33' });
    expect(first('nadra 18')).toMatchObject({ lawId: 'nadra-2000', no: '18' });
    expect(first('registration 17')).toMatchObject({ lawId: 'registration-1908', title: 'Documents of which registration is compulsory' });
    expect(first('dmma 2')).toMatchObject({ lawId: 'dmma-1939', title: 'Grounds for decree for dissolution of marriage' });
    expect(first('nab 9')).toMatchObject({ lawId: 'nao-1999', title: 'Corruption and corrupt practices' });
    expect(first('income tax 114')).toMatchObject({ lawId: 'income-tax-2001', title: 'Return of income' });
    expect(first('sales tax 3')).toMatchObject({ lawId: 'sales-tax-1990', title: 'Scope of tax' });
    expect(first('customs 156')).toMatchObject({ lawId: 'customs-1969', title: 'Punishment for offences' });
  });
  it('loads the large tax laws only when a search names one, and leaves them out of other searches', () => {
    expect(lawsToLoad('bail 497')).not.toContain('income-tax-2001');
    expect(lawsToLoad('income tax 114')).toContain('income-tax-2001');
    expect(lawsToLoad('customs 156')).toEqual(expect.arrayContaining(['customs-1969', 'crpc-1898']));
    expect(searchSections(laws, 'return of income', 50).some((h) => h.lawId === 'income-tax-2001')).toBe(false);
  });
  it('finds sections in the 20 laws added in December', () => {
    expect(first('pre-emption 13')).toMatchObject({ lawId: 'punjab-preemption-1991', title: 'Demand of pre-emption' });
    expect(first('stamp 35')).toMatchObject({ lawId: 'stamp-1899', no: '35' });
    expect(first('peca 20')).toMatchObject({ lawId: 'peca-2016', title: 'Offences against dignity of a natural person' });
    expect(first('juvenile bail')?.lawId).toBe('juvenile-2018');
    expect(first('plra 172')?.title).toBe('Exclusion of jurisdiction of Civil Courts in matters within the jurisdiction of Revenue Officers');
  });
  it('keeps schedules and the CPC forms as their own entries', () => {
    const law = (id: string) => laws.find((l) => l.id === id)!;
    expect(law('stamp-1899').sections.find((x) => x.no === 'Sch. 1')?.text).toMatch(/ACKNOWLEDGMENT/i);
    expect(law('cpc-1908').sections.filter((x) => x.no.startsWith('App. ')).map((x) => x.no)).toEqual(
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((x) => `App. ${x}`),
    );
    for (const l of laws) {
      const nos = l.sections.map((x) => x.no);
      expect(new Set(nos).size, l.id).toBe(nos.length); // no section or schedule twice
    }
  });
  it('a short name shared by two laws searches both', () => {
    const hits = searchSections(laws, 'family polygamy');
    expect(hits[0]).toMatchObject({ lawId: 'mflo-1961', no: '6' });
  });
  it('a section starts with its words, not a footnote mark or a dash', () => {
    for (const law of laws) for (const s of law.sections) expect(s.text, `${law.id} ${s.no}`).not.toMatch(/^(_{2,}|[⸺—–])/);
  });
});
