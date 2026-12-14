// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { relink } from '../../scripts/relink-statutes.mjs';

describe('linking stored judgments to newly added laws', () => {
  const row = { id: 'lhc-1', statutesCited: ['cpc-1908'] };
  it('adds the laws the text cites, after the ones already linked', () => {
    expect(relink(row, 'suit under section 42 of the Specific Relief Act, 1877 and Order XXXIX CPC').statutesCited).toEqual([
      'cpc-1908',
      'specific-relief-1877',
    ]);
  });
  it('never removes a link, and leaves an unchanged row as it is', () => {
    expect(relink(row, 'nothing relevant here')).toBe(row);
  });
  it('knows the new laws by their names', () => {
    const text = 'Guardians and Wards Act; Negotiable Instruments Act; Illegal Dispossession Act, 2005; Court Fees Act; Financial Institutions (Recovery of Finances) Ordinance, 2001; Succession Act';
    expect(relink({ id: 'x', statutesCited: [] }, text).statutesCited.sort()).toEqual(
      ['court-fees-1870', 'firf-2001', 'guardians-1890', 'illegal-dispossession-2005', 'nia-1881', 'succession-1925'],
    );
  });
  it("links each Civil Servants Act to its own law: Punjab's to Punjab's, the federal one to the federal", () => {
    expect(relink({ id: 'x', statutesCited: [] }, 'section 9 of the Punjab Civil Servants Act, 1974').statutesCited).toEqual(['punjab-civil-servants-1974']);
    expect(relink({ id: 'x', statutesCited: [] }, 'section 9 of the Sindh Civil Servants Act, 1973').statutesCited).toEqual(['sindh-civil-servants-1973']);
    expect(relink({ id: 'x', statutesCited: [] }, 'section 9 of the Khyber Pakhtunkhwa Civil Servants Act, 1973').statutesCited).toEqual([]);
    expect(relink({ id: 'x', statutesCited: [] }, 'section 9 of the Civil Servants Act, 1973').statutesCited).toEqual(['civil-servants-1973']);
  });
  it('knows the Punjab land laws', () => {
    const text = 'Punjab Pre-emption Act, 1991; West Pakistan Land Revenue Act, 1967; Punjab Tenancy Act, 1887; Stamp Act, 1899';
    expect(relink({ id: 'x', statutesCited: [] }, text).statutesCited.sort()).toEqual(
      ['punjab-land-revenue-1967', 'punjab-preemption-1991', 'punjab-tenancy-1887', 'stamp-1899'],
    );
  });
  it('knows the Registration Act (not the Societies Registration Act), DMMA, NAB and the tax laws', () => {
    const text = 'Registration Act, 1908; Dissolution of Muslim Marriages Act, 1939; National Accountability Ordinance, 1999; Income Tax Ordinance, 2001; Sales Tax Act, 1990; Customs Act, 1969';
    expect(relink({ id: 'x', statutesCited: [] }, text).statutesCited.sort()).toEqual(
      ['customs-1969', 'dmma-1939', 'income-tax-2001', 'nao-1999', 'registration-1908', 'sales-tax-1990'],
    );
    expect(relink({ id: 'x', statutesCited: [] }, 'the Societies Registration Act, 1860').statutesCited).toEqual([]);
  });
});
