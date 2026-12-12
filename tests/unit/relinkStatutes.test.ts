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
});
