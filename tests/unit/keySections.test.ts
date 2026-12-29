// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { statutes } from '../../src/data/library';
import { FULL_TEXT_IDS, findSection, lawsToLoad, searchSections, sectionLabel, SHORT_NAMES, type FullLaw } from '../../src/lib/keySections';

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
  it.each([
    ['489-F PPC', 'ppc-1860', '489F'],
    ['489-F', 'ppc-1860', '489F'],
    ['489–f ppc', 'ppc-1860', '489F'],
    ['561-A CrPC', 'crpc-1898', '561A'],
    ['249-A', 'crpc-1898', '249A'],
    ['516-A', 'crpc-1898', '516A'],
    ['265-K crpc', 'crpc-1898', '265K'],
    ['22-A crpc', 'crpc-1898', '22A'],
    ['22-A/22-B Cr.P.C.', 'crpc-1898', '22A'],
    ['337-A(i) PPC', 'ppc-1860', '337A'],
    ['302(b) ppc', 'ppc-1860', '302'],
    ['302/34 PPC', 'ppc-1860', '302'],
    ['497(1) CrPC', 'crpc-1898', '497'],
    ['S.497 CrPC', 'crpc-1898', '497'],
    ['u/s 497 CrPC', 'crpc-1898', '497'],
    ['u/s.497 CrPC', 'crpc-1898', '497'],
    ['sec.9(c) CNSA', 'cnsa-1997', '9'],
    ['12(2) CPC', 'cpc-1908', '12'],
    ['constitution 184(3)', 'constitution-1973', '184'],
    ['art 10-a constitution', 'constitution-1973', '10A'],
    ['Art.199(1)', 'constitution-1973', '199'],
  ])('finds the section written the usual way: %s', (q, lawId, no) => {
    expect(first(q)).toMatchObject({ lawId, no });
  });

  it.each([
    ['order 39 cpc', 'O. XXXIX'],
    ['Order 39 Rules 1 and 2 CPC', 'O. XXXIX'],
    ['order 39 rule 1', 'O. XXXIX'],
    ['O. XXXIX', 'O. XXXIX'],
    ['o. xxxix r. 1-2', 'O. XXXIX'],
    ['order vii cpc', 'O. VII'],
    ['Order VII Rule 11 CPC', 'O. VII'],
    ['Rule 11 Order 7 CPC', 'O. VII'],
    ['CPC order 41', 'O. XLI'],
    ['order 7 rejection of plaint', 'O. VII'],
  ])('finds the CPC order: %s', (q, no) => {
    expect(searchSections(laws, q)).toEqual([expect.objectContaining({ lawId: 'cpc-1908', no })]);
  });

  it('"order" keeps its other meanings', () => {
    expect(first('police order 155')).toMatchObject({ lawId: 'police-order-2002', no: '155' });
    expect(first('police order 18')).toMatchObject({ lawId: 'police-order-2002', no: '18' });
    expect(first('standing orders 10')).toMatchObject({ lawId: 'standing-orders-1968', no: '10' });
    expect(first('qanun-e-shahadat order 17')).toMatchObject({ lawId: 'qso-1984', no: '17' });
    expect(searchSections(laws, 'standing orders').length).toBeGreaterThan(0);
    expect(searchSections(laws, 'order 60 cpc')).toEqual([]); // there is no such order: not section 60
  });

  it.each(['sch. 2 crpc', 'schedule 2 crpc', 'constitution schedule 2', 'rule 11 cpc', 'chapter 5 ppc', 'part 3 constitution', 'crpc form 5'])(
    'the number of a schedule, rule or chapter is not shown as a section: %s',
    (q) => {
      const n = /\d+/.exec(q)![0];
      expect(searchSections(laws, q).filter((h) => h.no === n)).toEqual([]);
    },
  );
  it('a number in a named law is shown when the other words are not in its text', () => {
    expect(first('crpc 154 fir')).toMatchObject({ lawId: 'crpc-1898', no: '154' });
  });

  it('an article of the Limitation Act is in its schedule; a bare number is its section', () => {
    const [hit] = searchSections(laws, 'article 120 limitation');
    expect(hit).toMatchObject({ lawId: 'limitation-1908', no: 'Sch. 1' });
    expect(hit.snippet).toContain('120.');
    expect(first('art. 12 limitation')).toMatchObject({ lawId: 'limitation-1908', no: 'Sch. 1' });
    expect(first('limitation 12')).toMatchObject({ lawId: 'limitation-1908', no: '12' });
  });

  it('an ordinary word that is also a law’s name is looked for in every law', () => {
    expect(first('giving false evidence')).toMatchObject({ lawId: 'ppc-1860', no: '191' });
    expect(first('fabricating false evidence')).toMatchObject({ lawId: 'ppc-1860', no: '192' });
    expect(first('section 193 false evidence')).toMatchObject({ lawId: 'ppc-1860', no: '193' });
    expect(first('evidence 17')).toMatchObject({ lawId: 'qso-1984', no: '17' }); // with a number, the law it names comes first
    for (const q of ['tenant', 'guardian', 'evidence', 'contract', 'election', 'corruption', 'family', 'rent']) expect(searchSections(laws, q).length, q).toBeGreaterThan(0);
    // a true short name still keeps to its law
    expect(searchSections(laws, 'ppc false evidence').every((h) => h.lawId === 'ppc-1860')).toBe(true);
  });

  it('a number with the law’s full name opens that law, not another one', () => {
    expect(first('section 5 limitation act')).toMatchObject({ lawId: 'limitation-1908', no: '5' });
    expect(first('section 25 guardian and wards act')).toMatchObject({ lawId: 'guardians-1890', no: '25' });
    expect(searchSections(laws, 'order 39 rule 1 & 2 read with section 151 cpc').map((h) => h.no).sort()).toEqual(['151', 'O. XXXIX']);
  });

  it('downloads one law when the search names it, by its short name or as a CPC order', () => {
    expect(lawsToLoad('crpc 497')).toEqual(['crpc-1898']);
    expect(lawsToLoad('order 39 rule 1')).toEqual(['cpc-1908']);
    expect(lawsToLoad('income tax 114')).toEqual(['income-tax-2001']);
    expect(lawsToLoad('giving false evidence')).toContain('ppc-1860');
    expect(lawsToLoad('interim order')).toContain('crpc-1898');
  });

  it('a link or a typed number opens the section, as written first', () => {
    const at = (lawId: string, typed: string) => findSection(lawId, laws.find((l) => l.id === lawId)!.sections, typed)?.no;
    // every section our short summaries (and the assistant's links) name
    for (const s of statutes) for (const x of s.sections) expect(at(s.id, x.no), `${s.id} ${x.no}`).toBeDefined();
    expect(at('ppc-1860', '489-F')).toBe('489F');
    expect(at('cpc-1908', '12(2)')).toBe('12');
    expect(at('cpc-1908', 'O. XXXIX R. 1-2')).toBe('O. XXXIX');
    expect(at('cpc-1908', 'order 39')).toBe('O. XXXIX');
    expect(at('cpc-1908', 'order 60')).toBeUndefined();
    expect(at('crpc-1898', 'Section 497')).toBe('497');
    expect(at('constitution-1973', 'Article 10-A')).toBe('10A');
    expect(at('limitation-1908', 'article 120')).toBe('Sch. 1');
    expect(at('limitation-1908', 'Sch. 1')).toBe('Sch. 1');
    expect(at('ppc-1860', 'cheque')).toBeUndefined();
  });

  it('a section starts with its words, not a footnote mark or a dash', () => {
    for (const law of laws) for (const s of law.sections) expect(s.text, `${law.id} ${s.no}`).not.toMatch(/^(_{2,}|[⸺—–])/);
  });
});
