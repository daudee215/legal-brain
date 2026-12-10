import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  KP_BASE,
  PUNJAB_BASE,
  balochistanPdf,
  cleanTitle,
  finalise,
  kindOf,
  kpPdf,
  punjabPdf,
  pakistanCodePdf,
  parseArtList,
  parseBalochistan,
  parseDate,
  parsePakistanCode,
  parseSindhYear,
  parseSindhYears,
  yearOf,
} from '../../scripts/statutes/parse.mjs';
import { statutes } from '../../src/data/library';
import { findOfficialEntry, searchStatuteIndex, type IndexedStatute } from '../../src/lib/statuteIndex';

const fx = (f: string) => readFileSync(join('tests/fixtures/statutes', f), 'utf8');

describe('statute index helpers', () => {
  it('reads every date format the official sites use', () => {
    expect(parseDate('February 17 1975.')).toBe('1975-02-17');
    expect(parseDate('Mon Aug 02 ,2010')).toBe('2010-08-02');
    expect(parseDate('Wed Apr 20, 2005')).toBe('2005-04-20');
    expect(parseDate('05-Jan-2015')).toBe('2015-01-05');
    expect(parseDate('15-09-2025')).toBe('2025-09-15');
    expect(parseDate('5/20/2015 12:00:00 AM')).toBe('2015-05-20');
    expect(parseDate('31-02-20')).toBeUndefined();
    expect(parseDate('')).toBeUndefined();
  });

  it('takes the year and kind from the title, ignoring a repeal note', () => {
    expect(yearOf('Agricultural Development Bank Ordinance 1961(Repealed by Ord. 60 of 2002,s.2)')).toBe(1961);
    expect(yearOf('Some Act', 1999)).toBe(1999);
    expect(kindOf('Auqaf (Federal Control) (Repeal) Ordinance, 1979')).toBe('Ordinance');
    expect(kindOf('Acceding State (Property) Order, 1961')).toBe('Order');
    expect(kindOf('Code of Criminal Procedure, 1898')).toBe('Code');
    expect(kindOf('Code of Criminal Procedure (Sindh Amendment) Act, 2011')).toBe('Act');
    expect(kindOf('Apprenticeship Ordinance, 1962 (Repeal by Act I of 2019, s.18)')).toBe('Ordinance');
    expect(yearOf('Apprenticeship Ordinance, 1962 (Repeal by Act I of 2019, s.18)')).toBe(1962);
  });

  it('drops a review status from the title', () => {
    expect(cleanTitle('Code of Criminal Procedure (CrPC), 1898 (Under Review)')).toBe('Code of Criminal Procedure (CrPC), 1898');
  });

  it('tidies titles typed in capitals, keeping Roman numerals and initialisms', () => {
    expect(cleanTitle('INJURED PERSONS ( MEDICAL AID ) ACT, 2004')).toBe('Injured Persons (Medical Aid) Act, 2004');
    expect(cleanTitle('THE SINDH SERVICE TRIBUNALS (SECOND AMENDMENT) ACT, 2015.')).toBe('The Sindh Service Tribunals (Second Amendment) Act, 2015');
    expect(cleanTitle('KMC (AMENDMENT) ORDINANCE PART II')).toBe('KMC (Amendment) Ordinance Part II');
    expect(cleanTitle('4. The Caste Disabilities Act 1963.doc')).toBe('The Caste Disabilities Act 1963');
    expect(cleanTitle('Abandoned Properties (Management) Act, 1975')).toBe('Abandoned Properties (Management) Act, 1975');
  });
});

describe('Pakistan Code (real page, trimmed)', () => {
  const rows = parsePakistanCode(fx('pakistancode-letter-A.html'));

  it('reads title, number, date, category and the law’s own page', () => {
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      title: 'Abandoned Properties (Management) Act, 1975',
      year: 1975,
      kind: 'Act',
      no: 'XX of 1975',
      date: '1975-02-17',
      dept: 'Civil Laws',
      url: 'https://pakistancode.gov.pk/english/UY2FqaJw1-apaUY2Fqa-bpuUY2Fp-sg-jjjjjjjjjjjjj',
    });
  });

  it('marks repealed laws, but not a law that repeals another', () => {
    expect(rows.find((r) => r.title.startsWith('Agricultural Census Act'))).toMatchObject({ year: 1958, repealed: true });
    const auqaf = rows.find((r) => r.title.startsWith('Auqaf'));
    expect(auqaf).toMatchObject({ kind: 'Ordinance', year: 1979 });
    expect(auqaf).not.toHaveProperty('repealed');
  });

  it('finds the official PDF on a law page', () => {
    expect(pakistanCodePdf(fx('pakistancode-law.html'))).toBe('https://pakistancode.gov.pk/pdffiles/administratorc1450a7f4f2b3b5b93d09aca3418aa92.pdf');
  });
});

describe('Sindh Code (real pages, trimmed)', () => {
  it('lists the years', () => {
    expect(parseSindhYears(fx('sindh-chrono-act.html'), 'ACT')).toEqual([2026, 2025, 2024, 2023]);
  });

  it('reads a year’s Acts with number, date, document page and English PDF', () => {
    const rows = parseSindhYear(fx('sindh-act-2015.html'), 'ACT', 2015);
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows[1]).toEqual({
      title: 'Altaf Hussain University at Hyderabad Act, 2015',
      year: 2015,
      kind: 'Act',
      no: 'Act II of 2015',
      date: '2015-01-05',
      url: 'https://sindhlaws.gov.pk/LawDocument.aspx?PubID=PUB-15-000050&Lang=EN',
      pdf: 'https://sindhlaws.gov.pk/Setup/Publications_SindhCode/PUB-15-000050.pdf',
    });
  });

  it('gives no laws for an empty Ordinance block', () => {
    expect(parseSindhYear(fx('sindh-act-2015.html'), 'ORDINANCE', 2015)).toEqual([]);
  });
});

describe('KP Code and Punjab Code listings (real pages, trimmed)', () => {
  it('KP: department, number, promulgation date', () => {
    const rows = parseArtList(fx('kp-list.html'), KP_BASE);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toEqual({
      title: 'The Khyber Pakhtunkhwa Endowment Fund (Kalash Community) Act, 2026',
      year: 2026,
      kind: 'Act',
      no: 'Act No. I of 2026',
      date: '2026-02-09',
      dept: 'Climate Change, Forestry, Environment and Wildlife Department',
      url: 'https://kpcode.kp.gov.pk/homepage/lawDetails/1624',
    });
    expect(kpPdf(fx('kp-law.html'))).toBe('https://kpcode.kp.gov.pk/uploads/The_KP_Aasan_Karobar_Act_2025.pdf');
  });

  it('Punjab: the official PDF linked from a law page', () => {
    const page = '<a href="https://punjabcode.punjab.gov.pk/en/home">Home</a> <a target="_blank" href="https://punjabcode.punjab.gov.pk/uploads/articles/THE_PUNJAB_RENTED_PREMISES_ACT_2009.doc.pdf">Download</a>';
    expect(punjabPdf(page)).toBe('https://punjabcode.punjab.gov.pk/uploads/articles/THE_PUNJAB_RENTED_PREMISES_ACT_2009.doc.pdf');
    expect(punjabPdf('<a href="https://example.com/x.pdf">x</a>')).toBeUndefined();
  });

  it('Punjab: capitals tidied, Ordinance recognised', () => {
    const rows = parseArtList(fx('punjab-list.html'), PUNJAB_BASE);
    expect(rows.map((r) => [r.title, r.kind, r.no, r.date])).toEqual([
      ['Injured Persons (Medical Aid) Act, 2004', 'Act', 'Act XII of 2004', '2004-12-16'],
      ['Institute of Management Sciences Lahore Ordinance, 2002', 'Ordinance', 'Ordinance XXIII of 2002', '2002-04-10'],
      ['Institute of Southern Punjab Multan Act 2010', 'Act', 'Act XIV of 2010', '2010-08-02'],
    ]);
    expect(rows[0].url).toMatch(/^https:\/\/punjabcode\.punjab\.gov\.pk\/en\/show_article\//);
  });
});

describe('Balochistan Code (real page, trimmed)', () => {
  const rows = parseBalochistan(fx('balochistan-alphabetical.html'));

  it('reads the list from the hidden field, dropping numbering, file names and the doubled year', () => {
    expect(rows.map((r) => r.title)).toEqual([
      'The Caste Disabilities Removal West Pakistan Amendment Act 1963',
      'Archives Act 2014',
      'The Baln Horse Race Betting Tax (Repeal) Ordinance, 1985',
    ]);
    expect(rows[1]).toEqual({
      title: 'Archives Act 2014',
      year: 2014,
      kind: 'Act',
      no: 'Baln Act XXII of 2014',
      date: '2014-09-02',
      url: 'https://balochistancode.gob.pk/Document.aspx?wise=opendoc&docid=908&docc=859',
    });
  });

  it('finds the official PDF on a document page (always over https)', () => {
    expect(balochistanPdf(fx('balochistan-doc.html'))).toBe('https://balochistancode.gob.pk/lawdir/824213b1-5471-4dba-9d04-f74e95198791.pdf');
  });
});

describe('finalise', () => {
  it('gives stable unique ids and drops repeats of the same page', () => {
    const r = { year: 2005, kind: 'Act', url: 'u1', title: 'Al-Hamd University Act 2005' };
    const out = finalise([r, { ...r }, { ...r, url: 'u2' }, { ...r, title: 'Zebra Act', year: 1990, url: 'u3' }], 'balochistan');
    expect(out.map((x: { id: string }) => x.id)).toEqual(['balochistan-al-hamd-university-act-2005', 'balochistan-al-hamd-university-act-2005-2', 'balochistan-zebra-act-1990']);
  });
});

describe('committed statute index', () => {
  const meta = JSON.parse(readFileSync('public/statutes/meta.json', 'utf8'));

  it('names every official source, with a status and a count that matches its file', () => {
    expect(meta.sources.map((s: { id: string }) => s.id)).toEqual(['federal', 'punjab', 'sindh', 'kp', 'balochistan']);
    for (const s of meta.sources) {
      expect(['ok', 'unreachable', 'failed']).toContain(s.status);
      const file = `public/statutes/${s.id}.json`;
      expect(existsSync(file)).toBe(true);
      expect(statSync(file).size).toBeLessThan(3 * 1024 * 1024);
      const laws = JSON.parse(readFileSync(file, 'utf8'));
      expect(laws).toHaveLength(s.count);
      for (const l of laws.slice(0, 50)) {
        expect(new URL(l.url).hostname).toMatch(/(\.gov\.pk|\.gob\.pk)$/);
        if (l.pdf) expect(new URL(l.pdf).hostname).toMatch(/(\.gov\.pk|\.gob\.pk)$/);
      }
    }
  });

  it('every id is unique across sources', () => {
    const ids = meta.sources.flatMap((s: { id: string }) => JSON.parse(readFileSync(`public/statutes/${s.id}.json`, 'utf8')).map((l: { id: string }) => l.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('findOfficialEntry', () => {
  it('finds the Pakistan Code page of every summarised federal statute', () => {
    const federal = (JSON.parse(readFileSync('public/statutes/federal.json', 'utf8')) as Omit<IndexedStatute, 'province'>[]).map((l) => ({ ...l, province: 'Federal' as const }));
    if (!federal.length) return;
    for (const s of statutes.filter((x) => x.jurisdiction === 'Federal')) {
      const hit = findOfficialEntry(federal, s);
      expect(hit, s.title).toBeDefined();
      expect(hit!.url).toMatch(/^https:\/\/pakistancode\.gov\.pk\/english\//);
    }
  });
});

describe('searchStatuteIndex', () => {
  const laws: IndexedStatute[] = [
    { id: 'a', title: 'Punjab Rented Premises Act, 2009', year: 2009, kind: 'Act', province: 'Punjab', url: 'https://punjabcode.punjab.gov.pk/x', no: 'Act VII of 2009' },
    { id: 'b', title: 'Sindh Rented Premises Ordinance, 1979', year: 1979, kind: 'Ordinance', province: 'Sindh', url: 'https://sindhlaws.gov.pk/y' },
    { id: 'c', title: 'Limitation Act, 1908', year: 1908, kind: 'Act', province: 'Federal', url: 'https://pakistancode.gov.pk/z', repealed: false },
  ];

  it('matches every word, filters by province, and puts title matches first', () => {
    expect(searchStatuteIndex(laws, 'rented premises', '').map((l) => l.id)).toEqual(['a', 'b']);
    expect(searchStatuteIndex(laws, 'rented', 'Sindh').map((l) => l.id)).toEqual(['b']);
    expect(searchStatuteIndex(laws, '2009', '').map((l) => l.id)).toEqual(['a']);
    expect(searchStatuteIndex(laws, 'VII of 2009', '').map((l) => l.id)).toEqual(['a']);
    expect(searchStatuteIndex(laws, '', 'Federal').map((l) => l.id)).toEqual(['c']);
  });
});
