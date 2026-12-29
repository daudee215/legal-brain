import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { matchEntries, parseCaseNo } from '../../src/lib/causeList';
import { ihcBody, ihcDate, ihcSaysEmpty, parseIhcResponse } from '../../scripts/causelists/adapters/ihc.mjs';
import { fccCaseNo, fccPdfsFor, fccTitleInfo, parseFccPages } from '../../scripts/causelists/adapters/fcc.mjs';
import { PHC_BENCHES, parsePhcPages, parseResultPage, phcCaseNo } from '../../scripts/causelists/adapters/phc.mjs';
import { chooseCourts, COURTS } from '../../scripts/causelists/fetch.mjs';
import { districtDay, parseCourtOptions, parseSindhList, sindhCase, sindhDate, SINDH_DISTRICTS } from '../../scripts/causelists/adapters/sindh-district.mjs';
import { courts } from '../../src/data/courts';
import { parseLhc } from '../../scripts/causelists/adapters/pakistan-only.mjs';
import { parseShcHtml, shcDate } from '../../scripts/causelists/adapters/shc.mjs';
import { nextCourtDay, pktToday, robotsAllows, targetDays } from '../../scripts/causelists/lib/common.mjs';
import { mergeFrom, pruneAndIndex, writeDay } from '../../scripts/causelists/lib/output.mjs';

const fx = (f: string) => readFileSync(join('tests/fixtures/causelists', f), 'utf8');

describe('IHC adapter (real response, trimmed)', () => {
  const entries = parseIhcResponse(fx('ihc-2026-11-24.json'));

  it('normalises every row to an entry the matcher can parse', () => {
    expect(entries).toHaveLength(7);
    expect(entries[0]).toEqual({
      bench: 'THE HONOURABLE CHIEF JUSTICE, HONOURABLE MR. JUSTICE SHAHRUKH ARJUMAND',
      courtRoom: '1',
      srNo: 1,
      caseNo: 'W.P. 5490/2026',
      title: 'M/s MAFHH Enterprises v. CIR',
      stage: 'NOTICE CASES',
    });
    for (const e of entries) expect(parseCaseNo(e.caseNo), e.caseNo).not.toBeNull();
    expect(parseCaseNo(entries[0].caseNo)).toMatchObject({ family: 'wp', number: '5490', year: '2026' });
  });

  it('keeps clubbed cases with their main serial and drops advocate names', () => {
    const ica = entries.find((e) => e.caseNo === 'I.C.A. 207/2026');
    expect(ica).toMatchObject({ srNo: 2, courtRoom: '1' });
    expect(JSON.stringify(entries)).not.toMatch(/Advocate A|Advocate B/);
  });

  it('treats the "empty" answer as no list, but not rows it cannot read', () => {
    expect(parseIhcResponse('{"d":"\\"empty\\""}')).toEqual([]);
    expect(ihcSaysEmpty('{"d":"\\"empty\\""}')).toBe(true);
    const renamed = JSON.stringify({ d: JSON.stringify([{ CASE_NUMBER: 5490, CASEYEAR: 2026 }]) });
    expect(parseIhcResponse(renamed)).toEqual([]);
    expect(ihcSaysEmpty(renamed)).toBe(false);
  });

  it('builds the request the court page sends', () => {
    expect(ihcDate('2026-11-24')).toBe('24/11/2026');
    expect(ihcBody('2026-11-24', '2')._params).toMatchObject({ PSDATE: '24/11/2026', PEDATE: '24/11/2026', pCrt: '0', pType: 1, PCIRCUITCODE: '2' });
  });
});

describe('PHC adapter (real PDF text runs, trimmed)', () => {
  it('finds the PDF links in the form answer', () => {
    expect(parseResultPage(fx('phc-result.html'))).toEqual(['https://www.peshawarhighcourt.gov.pk/causeLists/2026_11_23_01_51_40_pm6112.pdf']);
    expect(parseResultPage('<p>No causelist</p>')).toEqual([]);
  });

  it('reads entries with court room, bench, serial, stage and parties', () => {
    const { pages } = JSON.parse(fx('phc-2026-11-24-pages.json'));
    const entries = parsePhcPages(pages);
    expect(entries[0]).toEqual({
      bench: 'MR. JUSTICE S.M. ATTIQUE SHAH, CHIEF JUSTICE',
      courtRoom: '1',
      srNo: 1,
      caseNo: 'Cr.R 215/2026',
      title: 'Kahaista Rahman v. State & Others',
      stage: 'MOTION CASES (VL)',
    });
    expect(entries.find((e) => e.caseNo === 'Cr.M(BA) 3395/2026')).toMatchObject({ srNo: 1, stage: 'NOTICE CASES (VL)', title: 'Muhammad Riaz v. The State etc' });
    // Deputy Registrar page: numbers split over two lines ("153-" / "P/2023"), no court number.
    const dr = entries.find((e) => e.caseNo === 'Cr.A 153-P/2023');
    expect(dr).toMatchObject({ srNo: 17, bench: 'DEPUTY REGISTRAR', stage: 'DEPUTY REGISTRAR CASES' });
    expect(dr?.courtRoom).toBeUndefined();
    expect(JSON.stringify(entries)).not.toContain('Advocate X');
    for (const e of entries) expect(parseCaseNo(e.caseNo), e.caseNo).not.toBeNull();
    expect(parseCaseNo('Cr.M(BA) 3395/2026')?.families).toContain('crlmisc');
  });

  it('normalises the case-number column', () => {
    expect(phcCaseNo('Cr.A 153- P/2023(8400 gm chars)(Criminal Appeal)')).toBe('Cr.A 153-P/2023');
    expect(phcCaseNo('W.P 14912/2026 (Criminal-Superdari) (288415)')).toBe('W.P 14912/2026');
    expect(phcCaseNo('(Criminal Revision)')).toBeNull();
  });
});

describe('PHC benches (real PDF text runs, trimmed)', () => {
  it('maps the app court ids to the bench numbers on the court form', () => {
    expect(PHC_BENCHES).toEqual({ phc: '1', 'phc-abbottabad': '2', 'phc-dikhan': '3', 'phc-mingora': '4', 'phc-bannu': '5' });
    expect(COURTS.map((c) => c.id)).toEqual(expect.arrayContaining(['phc-abbottabad', 'phc-dikhan', 'phc-mingora', 'phc-bannu', 'fcc']));
    for (const c of COURTS) expect(courts.some((k) => k.id === c.id), c.id).toBe(true);
  });

  it('reads the Mingora bench layout (no court number, bench letter in the case number)', () => {
    const { pages } = JSON.parse(fx('phc-mingora-2026-11-30-page1.json'));
    const entries = parsePhcPages(pages);
    expect(entries).toHaveLength(8);
    expect(entries[0]).toEqual({ bench: 'MR. JUSTICE DR. KHURSHID IQBAL', srNo: 1, caseNo: 'Cr.A 326-M/2026', title: 'Zarawar Khan Vs (Syed Kausar Ali Shah)', stage: 'MOTION CASES' });
    expect(parseCaseNo(entries[0].caseNo)).toMatchObject({ family: 'crlappeal', number: '326', suffix: 'M', year: '2026' });
    for (const e of entries) expect(parseCaseNo(e.caseNo), e.caseNo).not.toBeNull();
    expect(JSON.stringify(entries)).not.toContain('Advocate X');
  });
});

describe('FCC adapter (real listing and PDF text runs, trimmed)', () => {
  const listing = fx('fcc-listing-2026-11-28.json');
  const { weekly, supplementary } = JSON.parse(fx('fcc-2026-11-30-pages.json'));

  it('reads which days a list covers from its title', () => {
    expect(fccTitleInfo('FINAL_CAUSE_LIST_NO. 47 (30.11.2026 TO 04.12.2026)')).toEqual({ kind: 'final', number: '47', from: '2026-11-30', to: '2026-12-04' });
    expect(fccTitleInfo('SUPPLEMENTARY_CAUSE_LIST_NO. 281 (01.12.2026)')).toEqual({ kind: 'supp', number: '281', from: '2026-12-01', to: '2026-12-01' });
    expect(fccTitleInfo('FINAL_CAUSE_LIST_NO. 08-L (20.11.2026)')).toMatchObject({ number: '08-L', from: '2026-11-20' });
    expect(fccTitleInfo('Notice')).toBeNull();
  });

  it('reads a week over New Year that was printed with the old year twice', () => {
    const title = 'FINAL CAUSE LIST NO. 3-Q (30.12.2026 TO 01.01.2026)';
    expect(fccTitleInfo(title)).toEqual({ kind: 'final', number: '3-Q', from: '2026-12-30', to: '2027-01-01' });
    const file = { sha256: 'a'.repeat(64), contentType: 'application/pdf' };
    const one = JSON.stringify({ items: [{ body: { title, stationName: 'Quetta' }, listedAt: '2026-12-26', files: [file] }] });
    const days = ['2026-12-29', '2026-12-30', '2027-01-01', '2027-01-02'].filter((d) => fccPdfsFor(one, d).length);
    expect(days).toEqual(['2026-12-30', '2027-01-01']);
    // Any other mistake is left as it is: a year added to it would keep an old list open for months.
    expect(fccTitleInfo('FINAL CAUSE LIST NO. 4 (30.11.2026 TO 04.11.2026)')).toMatchObject({ from: '2026-11-30', to: '2026-11-04' });
  });

  it('picks every list covering the day, and only the newest issue of a revised list', () => {
    const titles = (d: string) => fccPdfsFor(listing, d).map((p) => p.title);
    expect(titles('2026-11-30')).toEqual(['FINAL_CAUSE_LIST_NO. 47 (30.11.2026 TO 04.12.2026)']);
    expect(titles('2026-12-01')).toEqual(['FINAL_CAUSE_LIST_NO. 47 (30.11.2026 TO 04.12.2026)', 'SUPPLEMENTARY_CAUSE_LIST_NO. 281 (01.12.2026)']);
    // List 46 (23–27 Nov) was re-issued for the 25th: the revision replaces it on that day only.
    expect(titles('2026-11-25')).toEqual(['FINAL_CAUSE_LIST_NO. 46_REVISED (25.11.2026)', 'SUPPLEMENTARY_CAUSE_LIST_NO. 280 (25.11.2026)']);
    expect(titles('2026-11-24')).toEqual(['FINAL_CAUSE_LIST_NO. 46 (23.11.2026 TO 27.11.2026)']);
    // A Lahore registry list is kept, with its station.
    expect(fccPdfsFor(listing, '2026-11-20').map((p) => p.station)).toContain('Lahore');
    expect(fccPdfsFor(listing, '2026-11-30')[0].url).toBe('https://fccp.gov.pk/api/public/site/files/f23419892317669fcb8d891fd87948fa756a31b39d9a00fc5d05b908f4f25d11');
    expect(fccPdfsFor('{"items":[]}', '2026-11-30')).toEqual([]);
  });

  it('reads bench, judges, serial, case number, parties and the day of each entry in a weekly list', () => {
    const entries = parseFccPages(weekly);
    expect(entries[0]).toEqual({
      bench: 'Bench I: JUSTICE AMIN-UD-DIN KHAN, CHIEF JUSTICE, JUSTICE AAMER FAROOQ',
      srNo: 1,
      caseNo: 'M.A. 5014/2026',
      title: 'Muhammad Taj v. Assistant Commissioner Rural, ICT, Islamabad and others',
      day: '2026-11-30',
    });
    // An application in a main case is listed under both numbers, with the same serial.
    expect(entries.filter((e) => e.srNo === 2 && e.day === '2026-11-30').map((e) => e.caseNo)).toEqual(['M.A. 5643/2026', 'C.P.L.A. 421-L/2021']);
    expect(entries.find((e) => e.caseNo === 'C.P.L.A. 813-K/2022')).toMatchObject({ srNo: 1, day: '2026-12-01' });
    expect(entries.find((e) => e.caseNo === 'F.C.P.L.A. 1663/2026')).toMatchObject({ srNo: 15, day: '2026-12-04', bench: 'Bench III' });
    expect(new Set(entries.map((e) => e.day))).toEqual(new Set(['2026-11-30', '2026-12-01', '2026-12-04']));
    for (const e of entries) expect(parseCaseNo(e.caseNo), e.caseNo).not.toBeNull();
    expect(parseCaseNo('C.P.L.A. 421-L/2021')).toMatchObject({ family: 'cpla', number: '421', suffix: 'L', year: '2021' });
    expect(parseCaseNo('F.C.P.L.A. 1663/2026')?.families).toContain('cpla');
    const json = JSON.stringify(entries);
    expect(json).not.toContain('Advocate X');
    expect(json).not.toMatch(/REGISTRAR|Page \d/);
  });

  it('keeps clubbed cases ("and (2)") with their main serial, also across a page break', () => {
    const entries = parseFccPages(supplementary);
    expect(entries[0]).toMatchObject({ bench: 'Special Bench I: JUSTICE AAMER FAROOQ, JUSTICE MUHAMMAD KARIM KHAN AGHA', srNo: 1, caseNo: 'C.A. 342-L/2015', day: '2026-12-01' });
    expect(entries.filter((e) => e.srNo === 1).map((e) => e.caseNo)).toEqual(['C.A. 342-L/2015', 'C.P.L.A. 2169-L/2017', 'C.M.A. 7664/2017', 'C.P.L.A. 2169-L/2017']);
    // "& C.M.A.4682/2012" in the case column, and page 2 opening with "and (2) C.P.L.A.38-Q/2022" for serial 2.
    expect(entries.filter((e) => e.srNo === 2).map((e) => e.caseNo)).toEqual(['C.P.L.A. 85-Q/2011', 'C.M.A. 4682/2012', 'C.P.L.A. 38-Q/2022', 'C.P.L.A. 296-Q/2018']);
    expect(JSON.stringify(entries)).not.toContain('Advocate X');
  });

  it('always says at which registry a list outside Islamabad is heard, with or without a bench label', () => {
    // A registry with one bench prints "BENCH -" at the top of the page, as on Lahore's list no. 10-L (28 Dec 2026).
    const page = (label?: string) => [
      [
        ...(label ? [{ x: 536, y: 922, s: label }] : []),
        { x: 498, y: 913, s: 'Monday, 28-Dec-2026' },
        { x: 29, y: 895, s: '5' },
        { x: 74, y: 895, s: 'F.C.P.L.A.252-L/2026' },
        { x: 236, y: 895, s: 'A.B. v. Province of Punjab' },
      ],
    ];
    const bench = (label?: string, station?: string) => parseFccPages(page(label), { station })[0].bench;
    expect(bench('BENCH -', 'Lahore')).toBe('Lahore Registry — Bench');
    expect(bench(undefined, 'Lahore')).toBe('Lahore Registry');
    expect(bench('BENCH - I', 'Lahore')).toBe('Lahore Registry — Bench I');
    expect(bench('BENCH - I')).toBe('Bench I');
    expect(bench()).toBeUndefined();
  });

  it('normalises a case-number line', () => {
    expect(fccCaseNo('C.P.L.A.421-L/2021')).toBe('C.P.L.A. 421-L/2021');
    expect(fccCaseNo('M.A.5014/2026 IN')).toBe('M.A. 5014/2026');
    expect(fccCaseNo('& C.M.A.4682/2012')).toBe('C.M.A. 4682/2012');
    expect(fccCaseNo('(Restoration Application)')).toBeNull();
    expect(fccCaseNo('[WP filed under Article 199 against order dated 12/2020]')).toBeNull();
  });
});

describe('Lahore High Court adapter (real response, trimmed)', () => {
  it('normalises the bench, room and serial and expands abbreviated case years', () => {
    const entries = parseLhc(fx('lhc-2026-11-27.html'), '2026-11-27');
    expect(entries).toHaveLength(3);
    expect(entries[1]).toEqual({
      bench: 'Mr. Justice Faisal Zaman Khan',
      courtRoom: '5',
      srNo: 2,
      caseNo: 'Writ Petition 69725/2026',
      title: 'Shehnaz Akhtar v. Secretary Specialized Healthcare & Medical Education etc',
      stage: 'FC',
    });
    expect(parseCaseNo(entries[1].caseNo)).toMatchObject({ family: 'wp', number: '69725', year: '2026' });
    expect(JSON.stringify(entries)).not.toMatch(/Advocate A|Advocate B/);
    expect(parseLhc(fx('lhc-2026-11-27.html'), '2026-11-30')).toEqual([]);
  });

  it('reads the bracketed numbers, the case types and the court rooms of the benches at Multan, Bahawalpur and Rawalpindi', () => {
    const html = fx('lhc-multan-2026-12-28.html');
    const entries = parseLhc(html, '2026-12-28', 'Multan');
    expect(entries.map((e) => e.caseNo)).toEqual([
      'Writ Petition 16360/2026',
      'C.M. 1 in Crl. Appeal 502/2025',
      'Crl. Misc. 8217-B/2026',
      'Crl. Misc. 10118-H/2026',
      'Writ Petition 7382/2026',
      'C.M. 1 in Writ Petition 7382/2026',
      'C.M. 5305 in RFA 9/2023',
      'Crl. Original 1180-W/2026',
      'F.A.O. 61/2026',
    ]);
    for (const e of entries) expect(parseCaseNo(e.caseNo), e.caseNo).not.toBeNull();
    expect(entries[2]).toMatchObject({ bench: 'Mr. Justice First Judge (Multan)', courtRoom: '1', srNo: 2, title: 'APPLICANT THREE v. STATE ETC' });
    expect(entries[4]).toMatchObject({ bench: 'Mr. Justice Second Judge, Mr. Justice Third Judge (Multan)', courtRoom: '3', srNo: 1 });
    expect(JSON.stringify(entries)).not.toContain('Advocate A');
    const hit = (caseNo: string) => matchEntries(entries, [{ id: 'c', caseNo, title: 'Someone Else v. Nobody' }])[0];
    expect(hit('Crl. Misc. 8217-B/2026')).toMatchObject({ kind: 'matched', srNo: 2, courtRoom: '1' });
    expect(hit('W.P. 7382/2026')).toMatchObject({ kind: 'matched', srNo: 1 });
    expect(hit('Crl. A. 502/2025')).toMatchObject({ kind: 'matched', srNo: 1 });
  });

  it('gives an application (C.M.) the number and year of its own case, and never guesses the year', () => {
    const row = (serial: string, category: string, no: string) => `<tr><td>${serial}</td><td>${category}</td><td>${no}</td><td>A.B. Vs C.D.</td><td>Advocate A</td><td>FC</td></tr>`;
    const list = (...rows: string[]) =>
      parseLhc(`<table><tr><th>24-12-2026<br />Single Bench<br />Mr. Justice First Judge<br />[ New Block - Court 5 ]</th></tr>${rows.join('')}</table>`, '2026-12-24').map((e) => e.caseNo);
    // The case is under the same serial number, and is a year older than the application in it.
    expect(list(row('3', 'Writ - Service', '51523/25'), row('and', 'Writ - Service', 'CM/1/51523/26'))).toEqual(['Writ Petition 51523/2025', 'C.M. 1 in Writ Petition 51523/2025']);
    expect(list(row('3', 'Writ - Service', 'CM/1/51523/26'), row('and', 'Writ - Service', '51523/25'))[0]).toBe('C.M. 1 in Writ Petition 51523/2025');
    // Another serial number is another case: nothing is borrowed from it, and the year is said to be the application's.
    const alone = list(row('3', 'Writ - Service', '51523/25'), row('4', 'Writ - Service', 'CM/1/51523/26'))[1];
    expect(alone).toBe('C.M. 1 in Writ Petition 51523 (C.M. filed 2026)');
    expect(parseCaseNo(alone)).toBeNull();
    // The longer form carries the year of the case itself.
    expect(list(row('1', 'Civil - Civil Revision - Suit', 'CM/2/2427379.22036-16/17'), row('2', 'Writ - Land', 'CM/79-B/858913.2-B-07/12'), row('3', 'ICA - Service', '3106/26'))).toEqual([
      'C.M. 2 in Civil Revision 22036/2016',
      'C.M. 79-B in Writ Petition 2-B/2007',
      'I.C.A. 3106/2026',
    ]);
    // None of these is a C.M. with the case's number.
    const cm = [{ id: 'c', caseNo: 'C.M. 51523/2026', title: 'X v. Y' }];
    expect(matchEntries([{ caseNo: alone }, { caseNo: 'C.M. 1 in Writ Petition 51523/2026' }], cm)).toEqual([]);
  });
});

describe('SHC adapter (SYNTHETIC fixture)', () => {
  it('maps columns by header and removes every trace of the advocate', () => {
    const r = parseShcHtml(fx('shc-synthetic.html'), ['42101-0000000-0', 'Example Advocate Name']);
    expect(r?.entries).toHaveLength(2);
    expect(r?.entries?.[0]).toMatchObject({ srNo: 12, caseNo: 'C.P. D-1234/2026', courtRoom: '5', stage: 'Katcha Peshi' });
    const json = JSON.stringify(r);
    expect(json).not.toMatch(/Example Advocate Name|42101|Another Lawyer/);
  });
  it('uses the court form date format', () => {
    expect(shcDate('2026-11-24')).toBe('24-Nov-2026');
  });
});

describe('Sindh district courts adapter (real answer, trimmed and anonymised)', () => {
  const list = parseSindhList(fx('sindh-district-2026-11-30.html'));

  it('reads the court, the list date and every row of every jurisdiction table', () => {
    expect(list.court).toBe('District & Sessions Judge, Karachi (South)');
    expect(list.date).toBe('30-Nov-2026');
    expect(list.entries).toHaveLength(15);
    expect(list.entries[0]).toEqual({
      bench: 'District & Sessions Judge, Karachi (South)',
      srNo: 1,
      caseNo: 'Criminal Bail Application 4948/2026',
      title: 'Applicant 1 son of Father 1 v. The State',
      stage: 'Next Waiting',
    });
    expect(list.entries.map((e) => e.srNo)).toEqual([1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1, 2, 3]);
  });

  it('writes case numbers the matcher understands (plural types, letter suffixes, a year inside the type)', () => {
    const nos = list.entries.map((e) => e.caseNo);
    expect(nos).toContain('Sindh Arms ACT, 2013 1472/2025');
    expect(nos).toContain('Special Case Narcotics 1751-A/2024');
    expect(nos).toContain('Civil Appeal 461/2026');
    for (const e of list.entries) expect(parseCaseNo(e.caseNo), e.caseNo).not.toBeNull();
    expect(parseCaseNo('Criminal Bail Application 4948/2026')).toMatchObject({ family: 'bail', number: '4948', year: '2026' });
    expect(parseCaseNo('Civil Appeal 461/2026')).toMatchObject({ family: 'ca', number: '461' });
    expect(parseCaseNo('Special Case Narcotics 1751-A/2024')).toMatchObject({ number: '1751', suffix: 'A', year: '2024' });
    expect(parseCaseNo('Sindh Arms ACT, 2013 1472/2025')).toMatchObject({ number: '1472', year: '2025' });
    expect(sindhCase('Criminal Appeals 38/2026, A son of B V/S The State')).toEqual({ caseNo: 'Criminal Appeal 38/2026', title: 'A son of B v. The State' });
    expect(parseCaseNo('Criminal Appeal 38/2026')).toMatchObject({ family: 'crlappeal' });
  });

  it('never keeps the advocate columns', () => {
    expect(JSON.stringify(list.entries)).not.toMatch(/ADVOCATE|ADVO-|Section 24 CPC|Clifton/);
  });

  it('treats an empty courtroom as no list', () => {
    expect(parseSindhList('<h3>IN THE COURT OF  <br>DAILY LIST (<b>)</b></h3>').entries).toEqual([]);
  });

  it('reads the courtroom list and builds the form date', () => {
    expect(parseCourtOptions('[{"courtcode":"23","court_name":"District &amp; Sessions Judge, Karachi (South)"},{"courtcode":"","court_name":"x"}]')).toEqual([
      { code: '23', name: 'District & Sessions Judge, Karachi (South)' },
    ]);
    expect(parseCourtOptions('{"error":1}')).toEqual([]);
    expect(sindhDate('2026-11-30')).toBe('30-Nov-2026');
  });

  it('fetches one district-court day per run (Monday to Saturday)', () => {
    // 2026-11-27 is a Friday; times are UTC (PKT = UTC+5).
    expect(districtDay('next', new Date('2026-11-27T14:00:00Z'))).toBe('2026-11-28'); // Friday evening → Saturday
    expect(districtDay('next', new Date('2026-11-28T14:00:00Z'))).toBe('2026-11-30'); // Saturday evening → Monday
    expect(districtDay('today', new Date('2026-11-30T01:00:00Z'))).toBe('2026-11-30');
    expect(districtDay('today', new Date('2026-11-29T01:00:00Z'))).toBe('2026-11-30'); // Sunday → Monday
  });

  it('still fetches the coming morning when GitHub starts the evening run after midnight in Pakistan', () => {
    // Real start times: the Friday 25 Dec 2026 run began at 00:44 PKT on Saturday and fetched Monday.
    expect(districtDay('next', new Date('2026-12-25T19:44:00Z'))).toBe('2026-12-26'); // Friday's run → Saturday
    expect(districtDay('next', new Date('2026-12-27T19:44:00Z'))).toBe('2026-12-28'); // Sunday's run → Monday
    expect(districtDay('next', new Date('2026-12-22T20:18:00Z'))).toBe('2026-12-23');
    expect(districtDay('next', new Date('2026-12-28T04:00:00Z'))).toBe('2026-12-29'); // 9 am: the next day again
    expect(districtDay('today', new Date('2026-12-25T19:44:00Z'))).toBe('2026-12-26');
  });

  it('runs the five Karachi districts only in their own group, under app court ids', () => {
    const ids = SINDH_DISTRICTS.map((d) => d.id);
    expect(ids).toEqual(['karachi-south-district', 'karachi-west-district', 'karachi-east-district', 'karachi-central-district', 'karachi-malir-district']);
    expect(chooseCourts({ group: 'sindh-district' }).map((c) => c.id)).toEqual(ids);
    const usual = chooseCourts({}).map((c) => c.id);
    for (const id of ids) expect(usual).not.toContain(id);
    expect(usual).toContain('ihc');
    for (const id of ids) expect(courts.find((k) => k.id === id)).toMatchObject({ level: 'District', city: 'Karachi' });
  });
});

describe('fetch job helpers', () => {
  it('respects robots.txt rules', () => {
    const robots = 'User-agent: *\nDisallow: /media/\nAllow: /media/public/\n\nUser-agent: BadBot\nDisallow: /';
    expect(robotsAllows(robots, '/media/x.pdf')).toBe(false);
    expect(robotsAllows(robots, '/media/public/x.pdf')).toBe(true);
    expect(robotsAllows(robots, '/causeLists/x.pdf')).toBe(true);
    expect(robotsAllows('User-agent: LegalBrainCauseListBot\nDisallow: /', '/anything')).toBe(false);
    expect(robotsAllows(null, '/anything')).toBe(true);
  });

  it('fetches today (if the courts sit) and the next court day, skipping the weekend', () => {
    // 2026-11-23 is a Monday; times are UTC (PKT = UTC+5).
    expect(targetDays(new Date('2026-11-23T14:00:00Z'))).toEqual(['2026-11-23', '2026-11-24']);
    expect(targetDays(new Date('2026-11-27T14:00:00Z'))).toEqual(['2026-11-27', '2026-11-30']); // Friday → Monday
    expect(targetDays(new Date('2026-11-28T14:00:00Z'))).toEqual(['2026-11-30']); // Saturday → Monday
    expect(pktToday(new Date('2026-11-23T20:00:00Z'))).toBe('2026-11-24'); // 1 am in Pakistan
    expect(nextCourtDay('2026-11-29')).toBe('2026-11-30');
  });

  it('writes day files, merges newer ones, prunes old days and indexes the rest', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cl-'));
    const pk = mkdtempSync(join(tmpdir(), 'clpk-'));
    writeDay(dir, 'ihc', '2026-11-24', { source: 's', entries: [{ caseNo: 'W.P. 1/2026' }] }, new Date('2026-11-23T13:30:00Z'));
    writeDay(dir, 'ihc', '2026-11-10', { source: 's', entries: [{ caseNo: 'W.P. 2/2026' }] });
    mkdirSync(join(pk, 'lhc'));
    writeFileSync(join(pk, 'lhc', '2026-11-24.json'), JSON.stringify({ court: 'lhc', date: '2026-11-24', fetchedAt: '2026-11-23T13:00:00Z', lines: ['W.P. 9/2026 A v. B'] }));
    writeFileSync(join(pk, 'lhc', 'evil.json'), '{}');
    expect(mergeFrom(pk, dir)).toBe(1);
    const index = pruneAndIndex(dir, '2026-11-19');
    expect(existsSync(join(dir, 'ihc', '2026-11-10.json'))).toBe(false);
    expect(index.files).toEqual([
      { court: 'ihc', date: '2026-11-24', count: 1, fetchedAt: '2026-11-23T13:30:00.000Z', path: 'ihc/2026-11-24.json' },
      { court: 'lhc', date: '2026-11-24', count: 1, fetchedAt: '2026-11-23T13:00:00Z', path: 'lhc/2026-11-24.json' },
    ]);
    expect(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).files).toHaveLength(2);
  });
});
