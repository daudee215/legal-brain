import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { caseNameBefore, findCitations, normaliseCitation, parseCitation, treatmentNear } from '../../src/lib/citations';
import { decodePrecedents, searchCited, unlistedCitation, type RawPrecedents } from '../../src/lib/precedents';

const cites = (s: string) => findCitations(s).map((c) => c.cite);

describe('citation extraction', () => {
  it.each([
    ['PLD 2015 SC 354', 'PLD 2015 SC 354'],
    ['P L D 2015 S.C. 354', 'PLD 2015 SC 354'],
    ['PLD 2015 Supreme Court 354', 'PLD 2015 SC 354'],
    ['2015 PLD SC 354', 'PLD 2015 SC 354'],
    ['P.L.D. 2015 S.C. (Pak) 354', 'PLD 2015 SC 354'],
    ['PLD 2010 Lahore 12', 'PLD 2010 Lah 12'],
    ['PLD 2010 Lah. 12', 'PLD 2010 Lah 12'],
    ['PLD 1999 Kar. 4', 'PLD 1999 Kar 4'],
    ['PLD 2018 Peshawar 77', 'PLD 2018 Pesh 77'],
    ['PLD 2012 Islamabad 5', 'PLD 2012 Isl 5'],
    ['PLD 2001 Quetta 9', 'PLD 2001 Quetta 9'],
    ['PLD 1990 FSC 1', 'PLD 1990 FSC 1'],
    ['PLD 2014 SC (AJ&K) 1', 'PLD 2014 SC (AJK) 1'],
    ['2025 PLD Lahore 123', 'PLD 2025 Lah 123'],
    ['PLJ 2015 SC 22', 'PLJ 2015 SC 22'],
    ['2014 SCMR 1630', '2014 SCMR 1630'],
    ['2014 S C M R 1630', '2014 SCMR 1630'],
    ['2014 S.C.M.R. 1630', '2014 SCMR 1630'],
    ['(2014 SCMR 1630)', '2014 SCMR 1630'],
    ['2021 CLC 123', '2021 CLC 123'],
    ['2010 CLC (Lahore) 123', '2010 CLC 123'],
    ['2019 P.Cr.L.J. 12', '2019 PCrLJ 12'],
    ['2019 PCr.LJ 12', '2019 PCrLJ 12'],
    ['2019 P Cr. L J 12', '2019 PCrLJ 12'],
    ['2019 PcrLJ 12', '2019 PCrLJ 12'],
    ['2020 PLC (C.S.) 5', '2020 PLC (C.S.) 5'],
    ['2020 PLC (CS) 5', '2020 PLC (C.S.) 5'],
    ['2020 P L C (C.S) 5', '2020 PLC (C.S.) 5'],
    ['2020 PLC 5', '2020 PLC 5'],
    ['2018 YLR 1', '2018 YLR 1'],
    ['2010 YLR Note 15', '2010 YLR Note 15'],
    ['2017 MLD 88', '2017 MLD 88'],
    ['2016 PTD 2388', '2016 PTD 2388'],
    ['2020 CLD 872', '2020 CLD 872'],
    ['2025 SHC KHI 266', '2025 SHC KHI 266'],
    ['2025 shc hyd 12', '2025 SHC HYD 12'],
    ['2023 SCP 123', '2023 SCP 123'],
    ['2024 LHC 1234', '2024 LHC 1234'],
    ['2025 PHC 4836', '2025 PHC 4836'],
    ['PLD 1966 (W.P.) Lahore 16', 'PLD 1966 Lah 16'],
    ['PLD 1959 (W. P) Karachi 423', 'PLD 1959 Kar 423'],
    ['PLD 1963 (West Pakistan) Lahore 575', 'PLD 1963 Lah 575'],
    ['PLD 2016 [Lahore] 73', 'PLD 2016 Lah 73'],
    ['PLD 2008 (SC) 438', 'PLD 2008 SC 438'],
    ['PLD 1995 LHR 76', 'PLD 1995 Lah 76'],
    ['PLD 2001 SC-607', 'PLD 2001 SC 607'],
    ['PLD 2005 Supreme Court page-600', 'PLD 2005 SC 600'],
    ['PLD 1988 Supreme Court (AJ &K) 203', 'PLD 1988 SC (AJK) 203'],
    ['PLD 2010 SC AJK 42', 'PLD 2010 SC (AJK) 42'],
    ['PLD 2026 FCC 19', 'PLD 2026 FCC 19'],
    ['2017 SCMR-1662', '2017 SCMR 1662'],
    ['2005 SCMR – 1857', '2005 SCMR 1857'],
    ['2012 SCMR, 455', '2012 SCMR 455'],
    ['2016 SCMR page-750', '2016 SCMR 750'],
    ['2007 PLC(CS) SC 140', '2007 PLC (C.S.) 140'],
    ['1983 PLC [CS] 498', '1983 PLC (C.S.) 498'],
    ['2021 YLR [Peshawar] 391', '2021 YLR 391'],
    ['2007 CLC Lahore 1679', '2007 CLC 1679'],
  ])('%s → %s', (raw, want) => {
    expect(cites(raw)).toEqual([want]);
  });

  it.each([
    'C.P.L.A. 534/2026',
    'Civil Petition No. 534 of 2026',
    'section 302 PPC 1860',
    'Article 199 of the Constitution of 1973',
    'dated 12.05.2015',
    'on 12-05-2015 SC 4',
    '2015 SC 354',
    'Crl. Misc. 123 of 2015',
    'W.P. No. 2015 of 2019',
    'Rs. 2015 SCMRS',
    'the year 2015 saw 354 cases',
    '2077 SCMR 474',
  ])('does not match %s', (raw) => {
    expect(cites(raw)).toEqual([]);
  });

  it('finds every citation in a passage, in order, with their offsets', () => {
    const text = 'Reliance is placed on PLD 2015 SC 354, 2014 SCMR 1630 and 2019 P.Cr.L.J. 12.';
    const found = findCitations(text);
    expect(found.map((c) => c.cite)).toEqual(['PLD 2015 SC 354', '2014 SCMR 1630', '2019 PCrLJ 12']);
    expect(text.slice(found[2].start, found[2].end)).toBe('2019 P.Cr.L.J. 12');
  });

  it('does not take the year of the next citation for a page number', () => {
    expect(cites('reported in 2013 SCMR, 2015 SCMR 353 and 2010 PLD Lahore, 2012 YLR 724')).toEqual(['2015 SCMR 353', '2012 YLR 724']);
  });

  it('normalises what a person types, and parses the parts', () => {
    expect(normaliseCitation(' p l d 2015 s.c. 354 ')).toBe('PLD 2015 SC 354');
    expect(normaliseCitation('bail')).toBeNull();
    expect(parseCitation('PLD 2015 SC 354')).toEqual({ journal: 'PLD', year: 2015, court: 'SC' });
    expect(parseCitation('2014 SCMR 1630')).toEqual({ journal: 'SCMR', year: 2014 });
    expect(parseCitation('2025 SHC KHI 266')).toEqual({ journal: 'SHC', year: 2025, court: 'SHC' });
  });
});

describe('case names and treatment', () => {
  const text =
    'Reliance is placed on the case of Muhammad Aslam v. The State (PLD 2015 SC 354) and Ghulam Rasool vs. Federation of Pakistan through Secretary [2014 SCMR 1630]. In re Abdul Majeed (1999 YLR 1) was distinguished. 3) Sirajuddin Paracha and 12 others v. Mehboob Elahi (PLD 1997 Kar 62).';
  const found = findCitations(text);
  const names = found.map((c, i) => caseNameBefore(text, c.start, i ? found[i - 1].end : 0));

  it('reads the case name written before a citation', () => {
    expect(names).toEqual(['Muhammad Aslam v. The State', 'Ghulam Rasool v. Federation of Pakistan through Secretary', 'In re Abdul Majeed', 'Sirajuddin Paracha and 12 others v. Mehboob Elahi']);
  });

  it('does not borrow a name from before an earlier citation', () => {
    const t = 'Muhammad Aslam v. The State (PLD 2015 SC 354), 2014 SCMR 1630';
    const f = findCitations(t);
    expect(caseNameBefore(t, f[1].start, f[0].end)).toBeNull();
  });

  it('keeps brackets that belong to the name and stops at ones that do not', () => {
    const t = 'see Neelofar Shah v. Ofspace (Pvt.) Ltd. (2013 CLD 114)';
    expect(caseNameBefore(t, findCitations(t)[0].start)).toBe('Neelofar Shah v. Ofspace (Pvt.) Ltd.');
  });

  it('reads treatment words near a citation', () => {
    expect(treatmentNear(text, found[0].start, found[0].end, found[1].start)).toContain('relied');
    expect(treatmentNear(text, found[2].start, found[2].end, found[3].start)).toContain('distinguished');
    const t = 'The view taken in PLD 2001 SC 1 was overruled.';
    const f = findCitations(t)[0];
    expect(treatmentNear(t, f.start, f.end)).toEqual(['overruled']);
  });

  // Passages from judgments in the library. A wrong "overruled" would tell a lawyer that good law is gone.
  const overruled = (t: string) => {
    const f = findCitations(t);
    return f.filter((c, i) => treatmentNear(t, c.start, c.end, f[i + 1]?.start).includes('overruled')).map((c) => c.cite);
  };
  it.each([
    ['the case of Basharat Ali v. Special Judge (PLD 2004 Lahore 199) was overruled by this Court in the case of Mirza Shaukat Baig v. Shahid Jamil (PLD 2005 SC 530), which is the correct law.', 'PLD 2004 Lah 199'],
    ['the said above case overruled the view taken in Sami Ullah Baloch case (PLD 2018 SC 405). For ready reference', 'PLD 2018 SC 405'],
    ['"Shafique Ahmed Khan v. NESCOM" [PLD 2016 SC 377], has overruled the law enunciated in the case titled "Pakistan Red Crescent Society v. Syed Nazir Gillani" [PLD 2005 SC 806]: the respondents', 'PLD 2005 SC 806'],
    ['The earlier view taken in Habib and Company v. MCB Bank Ltd. (PLD 2020 SC 227) was expressly overruled.', 'PLD 2020 SC 227'],
    ['“Khizer Hayat and others v. Inspector-General of Police (Punjab), Lahore” (PLD 2005 Lahore 470) has only been partially overruled by the case of “Younas Abbas v. Additional Sessions Judge, Chakwal” (PLD 2016 SC 581)', 'PLD 2005 Lah 470'],
    ['“Muhammad Ali v. Additional I.G., Faisalabad and others” (PLD 2014 SC 753), also stands overruled by Younas Abbas’s case', 'PLD 2014 SC 753'],
    ['“NAVEED HUSSAIN Versus The STATE” reported as P L D 2020 Lahore 382, (supra) requires to be overruled and we do so.', 'PLD 2020 Lah 382'],
    ['Their Lordships overruled Subedar Abdul Rehman and another v. The State (1981 PCr.LJ 61) which held', '1981 PCrLJ 61'],
    ['Abdul Razak v. Karachi Building Control Authority PLD 1994 SC 512 was held to be not reflecting the correct legal position, overruled in the case of Ardeshir Cowasjee v. Karachi Building Control Authority 1999 SCMR 2883.', 'PLD 1994 SC 512'],
  ])('marks only the case that was overruled: %s', (t, want) => {
    expect(overruled(t)).toEqual([want]);
  });
  it.each([
    'reported as Jamal Jute Baling & Co v. M. Sarkies & Sons (PLD 1971 SC 784) has not been overruled.',
    'Workers Party Pakistan v. Federation of Pakistan (PLD 2012 SC 681). Thus, the petitions are maintainable and objection is overruled.',
    'the objection raised thereof is overruled in terms of dicta laid down in Secretary, Establishment Division v. Aftab Maneka, 2015 SCMR 1006.',
    'is without merit and is accordingly overruled. Reliance is placed upon Wali Ahmad v. Collector, Land Acquisition (1985 SCMR 224)',
    'Muhammad Ramzan v. The State (1987 SCMR 272), wherein the objection of such nature was overruled',
    'the earlier decisions were overruled, and it was held that the powers are quasi-judicial in PLD 2016 SC 581',
    'Taqi Shah had been overruled the very same year by the Supreme Court in the judgment reported as 2018 SCMR 1607.',
    'the law enunciated in Ahmed Ali U. Qureshi (PLD 2008 SC 522) should be declared as per incuriam and the said judgment should be overruled.',
    'Gul Taiz Khan Marwat v. Registrar, Peshawar High Court [PLD 2021 SC 391], which overruled prior contrary views',
    'this Court has overruled the same. Learned counsel relied upon Shamir Vs. Faiz Elahi (1993 SCMR 145)',
  ])('does not call a case overruled when the words say something else: %s', (t) => {
    expect(overruled(t)).toEqual([]);
  });
});

describe('precedents index', () => {
  const raw = JSON.parse(readFileSync('public/caselaw/precedents.json', 'utf8')) as RawPrecedents;
  const meta = JSON.parse(readFileSync('public/caselaw/precedents-meta.json', 'utf8'));
  const { list } = decodePrecedents(raw);

  it('is consistent: counts cover the stored ids, sorted most cited first, no duplicates', () => {
    expect(list.length).toBe(raw.m.listed);
    expect(raw.m.listed).toBeLessThanOrEqual(raw.m.distinct);
    expect(meta.judgments).toBe(raw.m.judgments);
    const seen = new Set<string>();
    list.forEach((p, i) => {
      expect(p.count).toBeGreaterThanOrEqual(p.citedBy.length);
      expect(p.citedBy.length).toBeGreaterThan(0);
      expect(p.citedBy.length).toBeLessThanOrEqual(200);
      expect(new Set(p.citedBy).size).toBe(p.citedBy.length);
      if (i) expect(list[i - 1].count).toBeGreaterThanOrEqual(p.count);
      expect(seen.has(p.citation)).toBe(false);
      seen.add(p.citation);
      // every stored citation is already in its normal form
      expect(normaliseCitation(p.citation)).toBe(p.citation);
      for (const v of Object.values(p.treatment)) expect(v).toBeLessThanOrEqual(p.count);
    });
    expect(list.reduce((n, p) => n + p.count, 0)).toBeLessThanOrEqual(raw.m.mentions);
  });

  it('only links citations to judgments that exist in the library', () => {
    const ids = new Set<string>();
    for (const folder of ['sc', 'shc', 'lhc', 'ihc', 'phc', 'gbsac', 'pakistancaselaw']) {
      for (const j of JSON.parse(readFileSync(`public/caselaw/${folder}/index.json`, 'utf8')) as { id: string }[]) ids.add(j.id);
    }
    for (const p of list) {
      for (const id of p.citedBy) expect(ids.has(id), id).toBe(true);
      if (p.ourId) expect(ids.has(p.ourId), p.ourId).toBe(true);
    }
  });

  it('leaves out the "overruled" counts of a list built with the old, loose rule', () => {
    const row = { c: '1999 SCMR 2883', n: 71, i: [], x: { o: 1, r: 3 } };
    expect(decodePrecedents({ ...raw, v: 1, p: [row] }).list[0].treatment).toMatchObject({ overruled: 0, relied: 3 });
    expect(decodePrecedents({ ...raw, v: 2, p: [row] }).list[0].treatment).toMatchObject({ overruled: 1, relied: 3 });
  });

  it('says when a full citation is not in the list, so near matches are not taken for it', () => {
    expect(unlistedCitation(list, 'PLD 2006 SC 78')).toBe('PLD 2006 SC 78');
    expect(searchCited(list, 'PLD 2006 SC 78').map((p) => p.citation)).not.toContain('PLD 2006 SC 78');
    expect(unlistedCitation(list, list[0].citation)).toBeNull();
    expect(unlistedCitation(list, 'Tariq Pervez')).toBeNull();
  });

  it('searches by citation however it is written, by name, journal and year', () => {
    const top = list[0];
    expect(searchCited(list, top.citation.toLowerCase().replace(/ /g, '  '))[0].citation).toBe(top.citation);
    expect(searchCited(list, '', 'PLD').every((p) => p.journal === 'PLD')).toBe(true);
    const named = list.find((p) => p.title && /The State/.test(p.title))!;
    expect(searchCited(list, `${named.title!.split(' ')[0]} state`)).toContain(named);
    expect(searchCited(list, String(top.year)).every((p) => p.hay.includes(String(top.year)))).toBe(true);
  });
});
