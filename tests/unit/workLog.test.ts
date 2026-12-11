import { describe, expect, it } from 'vitest';
import { hm, minutesByPerson, nextFileNo, numbersForOldCases, parseDuration, totalMinutes } from '../../src/lib/workLog';

describe('file numbers', () => {
  it('continue the series of the year', () => {
    expect(nextFileNo([], 2027)).toBe('2027/001');
    expect(nextFileNo([{ fileNo: '2027/009' }, { fileNo: '2026/040' }, { fileNo: 'odd' }], 2027)).toBe('2027/010');
  });
  it('number older cases by filing date, per year, after those already numbered', () => {
    const m = numbersForOldCases([
      { id: 'a', filedOn: '2026-05-01' },
      { id: 'b', filedOn: '2025-01-01' },
      { id: 'c', filedOn: '2026-01-01', fileNo: '2026/001' },
      { id: 'd', filedOn: '2026-02-01' },
    ]);
    expect(Object.fromEntries(m)).toEqual({ b: '2025/001', d: '2026/002', a: '2026/003' });
  });
});

describe('work log', () => {
  it('reads what people type as time spent', () => {
    expect(['1:30', '1.5', '90m', '2h', '45', '1.5 hrs', 'x', '1:75'].map(parseDuration)).toEqual([90, 90, 90, 120, 45, 90, null, null]);
  });
  it('totals and splits by person within the dates', () => {
    const cases = [
      { work: [{ id: '1', date: '2027-01-05', minutes: 90, note: '', by: 'u1' }, { id: '2', date: '2026-12-01', minutes: 60, note: '', by: 'u1' }] },
      { work: [{ id: '3', date: '2027-01-06', minutes: 120, note: '', by: 'u2' }] },
      {},
    ];
    expect(totalMinutes(cases[0].work)).toBe(150);
    expect(hm(150)).toEqual({ h: 2, m: 30 });
    expect(minutesByPerson(cases, [{ id: 'u1', name: 'Ali' }, { id: 'u2', name: 'Sara' }], '2027-01-01', '2027-01-31')).toEqual([
      { id: 'u2', name: 'Sara', minutes: 120 },
      { id: 'u1', name: 'Ali', minutes: 90 },
    ]);
  });
});

describe('work log CSV', () => {
  it('quotes text and defuses spreadsheet formulas', async () => {
    const { workCsv } = await import('../../src/lib/workLog');
    const csv = workCsv([{ id: '1', date: '2027-01-05', minutes: 90, note: '=HYPERLINK("x") "draft"', by: 'u1' }], [{ id: 'u1', name: 'Ali' }]);
    expect(csv.split('\r\n')[1]).toBe('"2027-01-05","Ali",90,1.50,"\'=HYPERLINK(""x"") ""draft"""');
  });
});
