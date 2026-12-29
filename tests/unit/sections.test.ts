// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sectionsCited } from '../../scripts/lib/sections.mjs';
import { validSections } from '../../scripts/fill-sections.mjs';
import { LAWS } from '../../scripts/import-sc-judgments.mjs';

const valid = validSections() as Record<string, Set<string>>;
const incomeTax = (LAWS as [string, string, RegExp][]).find(([id]) => id === 'income-tax-2001')![2];

describe('the sections a judgment cites', () => {
  it('reads lists, sub-sections, Articles and CPC Orders, and keeps only real sections', () => {
    const text =
      'petition under section 497(2) Cr.P.C. for offences under sections 302, 324 and 34 PPC read with Article 199 of the Constitution; ' +
      'application under Order XXXIX Rules 1 & 2 CPC; S. 12(2) C.P.C.; section 9999 PPC; Article 129(g) of the Qanun-e-Shahadat Order';
    expect(sectionsCited(text, valid)).toEqual([
      'crpc-1898:497', 'ppc-1860:302', 'ppc-1860:324', 'ppc-1860:34', 'cpc-1908:12', 'qso-1984:129', 'constitution-1973:199', 'cpc-1908:O. XXXIX',
    ]);
  });
  it('puts the most cited first and stops at the limit', () => {
    expect(sectionsCited('section 302 PPC. section 324 PPC. section 324 PPC.', valid)).toEqual(['ppc-1860:324', 'ppc-1860:302']);
    expect(sectionsCited('sections 302, 324, 34, 109 PPC', valid, 2)).toHaveLength(2);
  });
  it('does not take a section without its law, or another province’s Civil Servants Act', () => {
    expect(sectionsCited('under section 497 of the Act', valid)).toEqual([]);
    expect(sectionsCited('section 9 of the Punjab Civil Servants Act', valid)).toEqual(['punjab-civil-servants-1974:9']);
    expect(sectionsCited('section 9 of the Sindh Civil Servants Act', valid)).toEqual(['sindh-civil-servants-1973:9']);
    expect(sectionsCited('section 9 of the Khyber Pakhtunkhwa Civil Servants Act', valid)).toEqual([]);
    expect(sectionsCited('ejectment under section 15 of the Sindh Rented Premises Ordinance, 1979 and section 13 of the West Pakistan Urban Rent Restriction Ordinance', valid)).toEqual(['sindh-rent-1979:15', 'urban-rent-1959:13']);
    expect(sectionsCited('section 9 of the Civil Servants Act, 1973', valid)).toEqual(['civil-servants-1973:9']);
    expect(sectionsCited('section 20 of the Societies Registration Act', valid)).toEqual([]);
  });
  it('reads the laws added on 14 December, and not the provinces’ own Service Tribunals or Industrial Relations Acts', () => {
    expect(sectionsCited('intra-court appeal under section 3 of the Law Reforms Ordinance, 1972', valid)).toEqual(['law-reforms-1972:3']);
    expect(sectionsCited('section 4 of the Service Tribunals Act, 1973', valid)).toEqual(['service-tribunals-1973:4']);
    expect(sectionsCited('section 4 of the Punjab Service Tribunals Act, 1974', valid)).toEqual([]);
    expect(sectionsCited('section 33 of the Industrial Relations Act, 2012', valid)).toEqual(['ira-2012:33']);
    expect(sectionsCited('section 33 of the Sindh Industrial Relations Act, 2013', valid)).toEqual([]);
    expect(sectionsCited('sections 4 and 5 of the Explosive Substances Act, 1908 and section 5 of the Offence of Zina (Enforcement of Hudood) Ordinance, 1979', valid)).toEqual([
      'explosive-substances-1908:4', 'explosive-substances-1908:5', 'zina-1979:5',
    ]);
  });
  it('reads the laws added later: Registration Act, DMMA, NAB Ordinance, Income Tax', () => {
    expect(sectionsCited('unregistered under section 17 of the Registration Act; section 9(a)(vi) of the National Accountability Ordinance, 1999', valid)).toEqual(['registration-1908:17', 'nao-1999:9']);
    expect(sectionsCited('section 2(ii) of the Dissolution of Muslim Marriages Act, 1939 and section 122(5A) of the Income Tax Ordinance, 2001', valid)).toEqual(['dmma-1939:2', 'income-tax-2001:122']);
  });
  it('does not take the repealed Income Tax Ordinance of 1979 for the one of 2001', () => {
    for (const name of ['Ordinance, 1979', 'Ordinance 1979 (since repealed)', 'Ordinance ,1979', 'Ordinance (XXXI of 1979)', 'Ordinance, (XXXI of) 1979', 'Ordinance of 1979']) {
      expect(sectionsCited(`notice under Section 61 of the Income Tax ${name}`, valid)).toEqual([]);
      expect(incomeTax.test(`the Income Tax ${name}`)).toBe(false);
    }
    for (const name of ['Ordinance, 2001', 'Ordinance', 'Ordinance, 2001 (as the Ordinance of 1979 was repealed)']) {
      expect(sectionsCited(`section 122 of the Income Tax ${name}`, valid)).toEqual(['income-tax-2001:122']);
      expect(incomeTax.test(`the Income Tax ${name}`)).toBe(true);
    }
  });
  it('with no year, means the Ordinance of 1979 in a judgment that is about that one', () => {
    // shc-138371, shc-122314, sc-c-a-1590-2006
    const old = 'a reference under section 136 of the Income Tax Ordinance, 1979. An order under section 62 of the Income Tax Ordinance';
    expect(sectionsCited(old, valid)).toEqual([]);
    expect(incomeTax.test(old)).toBe(false);
    const both = `${old}; section 156 of the 1979 Ordinance is now section 221 of the Income Tax Ordinance, 2001`;
    expect(sectionsCited(both, valid)).toEqual(['income-tax-2001:221']);
    expect(incomeTax.test(both)).toBe(true);
    const current = 'notice under section 122 of the Income Tax Ordinance, 2001, which took the place of the Income Tax Ordinance, 1979. Section 120 of the Income Tax Ordinance';
    expect(sectionsCited(current, valid)).toEqual(['income-tax-2001:122', 'income-tax-2001:120']);
  });
  it('reads "9-C CNSA" as section 9, clause (c), and does so for no other law', () => {
    expect(sectionsCited('FIR under section 9-C of the Control of Narcotic Substances Act, 1997', valid)).toEqual(['cnsa-1997:9']);
    expect(sectionsCited('u/s 9-B CNSA', valid)).toEqual(['cnsa-1997:9']);
    expect(sectionsCited('u/s 9-K CNSA; section 23-C of the Contract Act; section 6-B PPC', valid)).toEqual([]);
  });
  it('the counts file agrees with the Case Law lists', () => {
    const counts = JSON.parse(readFileSync('public/caselaw/sections.json', 'utf8')) as Record<string, number>;
    const tally: Record<string, number> = {};
    for (const court of ['gbsac', 'ihc', 'lhc', 'pakistancaselaw', 'phc', 'sc', 'shc']) {
      for (const row of JSON.parse(readFileSync(`public/caselaw/${court}/index.json`, 'utf8')) as { sections?: string[] }[]) {
        for (const s of row.sections ?? []) tally[s] = (tally[s] ?? 0) + 1;
      }
    }
    expect(counts).toEqual(tally);
    for (const key of Object.keys(counts)) {
      const [law, no] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      expect(valid[law]?.has(no), key).toBe(true);
    }
  });
});
