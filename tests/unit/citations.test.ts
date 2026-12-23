import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { caseNameBefore, findCitations, normaliseCitation, parseCitation, treatmentNear } from '../../src/lib/citations';
import { decodePrecedents, searchCited, type RawPrecedents } from '../../src/lib/precedents';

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

  it('searches by citation however it is written, by name, journal and year', () => {
    const top = list[0];
    expect(searchCited(list, top.citation.toLowerCase().replace(/ /g, '  '))[0].citation).toBe(top.citation);
    expect(searchCited(list, '', 'PLD').every((p) => p.journal === 'PLD')).toBe(true);
    const named = list.find((p) => p.title && /The State/.test(p.title))!;
    expect(searchCited(list, `${named.title!.split(' ')[0]} state`)).toContain(named);
    expect(searchCited(list, String(top.year)).every((p) => p.hay.includes(String(top.year)))).toBe(true);
  });
});
