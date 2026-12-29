// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { benchFromText, cleanName, makeRoster, misreadCost, splitNames } from '../../scripts/lib/judges.mjs';
import { fillJudges } from '../../scripts/fill-judges.mjs';
import { judgesOf } from '../../scripts/high-court-import.mjs';

const rows = (name: string, count: number, from: number, to = from) =>
  Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, date: `${from + (i % (to - from + 1))}-01-01`, judges: [name] }));

const index = [
  ...rows('Justice Wiqar Ahmad', 30, 2019, 2026),
  ...rows('Justice Waqar Ahmad Seth', 30, 2011, 2020),
  ...rows('Justice Ikramullah Khan', 30, 2013, 2020),
  ...rows('Justice Inam Ullah Khan', 30, 2025, 2026),
  ...rows('Justice Dr. Khurshid Iqbal', 30, 2022, 2026),
  ...rows('Justice Syed Muhammad Attique Shah', 30, 2017, 2026),
  ...rows('Justice Wigar Ahmad', 4, 2021),
  ...rows('Justice Dr. Khurshid lqbal', 3, 2024),
];

describe('judges’ names', () => {
  it('takes a name after "Justice" in the text only as far as it is capitalised', () => {
    // lhc-20113881, lhc-20114141, lhc-20269738, phc-6112640801783300034
    expect(judgesOf('The Hon’ble Chief Justice while dismissing the writ petition has observed as under', true)).toEqual([]);
    expect(judgesOf('the system of administration of justice was to help and not to thwart', true)).toEqual([]);
    expect(judgesOf('placed before the Hon’ble Chief Justice as well.', true)).toEqual([]);
    expect(judgesOf('Mr. Justice Ijaz Anwar when informed that one of the accused', true)).toEqual(['Justice Ijaz Anwar']);
    expect(judgesOf('Mr. Justice Khurshid lqbal, Mr. Justice Salah ud Din, JUSTICE SYED ARSHAD ALI', true)).toEqual(['Justice Khurshid lqbal', 'Justice Salah ud Din', 'Justice Syed Arshad Ali']);
    // The court's own bench field is trusted as it is.
    expect(judgesOf('justice ijaz anwar')).toEqual(['Justice ijaz anwar']);
  });

  it('leaves out phrases that are no one’s name, and keeps a judge the court has few judgments from', () => {
    const names = ['Justice Affairs', 'Justice Officio', 'Justice Sharif Scheme', 'Justice Aluminum', 'Justice The State', 'Justice Was To Help', 'Justice Of This', 'Justice As Well', 'Justice While'];
    const { next } = fillJudges([...index, ...names.map((name, i) => ({ id: `x-${i}`, date: '2022-01-01', judges: [name, 'Justice Wiqar Ahmad'] })), { id: 'new', date: '2026-01-01', judges: ['Justice Musarrat Hilali'] }], () => []);
    expect(next.filter((row: { id: string }) => row.id.startsWith('x-')).map((row: { judges: string[] }) => row.judges)).toEqual(names.map(() => ['Justice Wiqar Ahmad']));
    expect(next.at(-1)!.judges).toEqual(['Justice Musarrat Hilali']);
  });

  it('cleans what a bench line leaves around a name', () => {
    expect(cleanName('Justice Ijaz Anwar and')).toBe('Justice Ijaz Anwar');
    expect(cleanName('Justice Mushir Alam, Chairman')).toBe('Justice Mushir Alam');
    expect(cleanName('Justice SYED ARSHAD ALI')).toBe('Justice Syed Arshad Ali');
    expect(cleanName('Justice Muhammad Hasan (Akber)')).toBe('Justice Muhammad Hasan (Akber)');
    expect(splitNames('Justice Judge Mr. Justice Gulzar Ahmed, Mr. Justice Bin Yamin')).toEqual(['Justice Gulzar Ahmed', 'Justice Bin Yamin']);
  });

  it('a scan’s usual misreadings cost little, other differences a lot', () => {
    expect(misreadCost('Wigar Ahmad', 'Wiqar Ahmad')).toBeLessThan(0.5);
    expect(misreadCost('Waqar Ahmad', 'Wiqar Ahmad')).toBeGreaterThanOrEqual(1);
  });

  it('gives each judge one spelling, without merging two judges', () => {
    const roster = makeRoster(index);
    expect(roster.names('Justice Wigar Ahmad')).toEqual(['Justice Wiqar Ahmad']);
    expect(roster.names('Justice Dr. Khurshid lqbal')).toEqual(['Justice Dr. Khurshid Iqbal']);
    expect(roster.names('Justice S.M. Attique Shah')).toEqual(['Justice Syed Muhammad Attique Shah']);
    expect(roster.names('Justice Waqar Ahmad Seth')).toEqual(['Justice Waqar Ahmad Seth']);
    expect(roster.names('Justice Inam Ullah Khan')).toEqual(['Justice Inam Ullah Khan']);
    expect(roster.names('Justice of Peace')).toEqual([]);
  });

  it('reads a Bench from the judgment, only names on the roster, only in their years', () => {
    const roster = makeRoster(index);
    const lines = ['IN THE PESHAWAR HIGH COURT', 'Facts and arguments.', 'Announced 15.10.2025 JUDGE JUDGE',
      "(D.B) Hon'ble Mr. Justice Wigar Ahmad & Hon'ble Mr. Justice Inam Ullah Khan"];
    expect(benchFromText(lines, roster, 2025)).toEqual(['Justice Wiqar Ahmad', 'Justice Inam Ullah Khan']);
    // Inam Ullah Khan sat from 2025: a 2015 judgment naming him is quoting, not his Bench.
    expect(benchFromText(lines, roster, 2015)).toEqual([]);
    const signed = ['Facts.', 'The appeal is dismissed.', '(WIQAR AHMAD)', 'JUDGE'];
    expect(benchFromText(signed, roster, 2024)).toEqual(['Justice Wiqar Ahmad']);
  });

  it('fills a list, leaving rows that need nothing untouched', () => {
    const row = { id: 'phc-1', date: '2025-05-01', judges: [] as string[] };
    const { next, found } = fillJudges([...index, row], (r: { id: string }) => (r.id === 'phc-1' ? ["(SB) Hon'ble Mr. Justice Inam Ullah Khan"] : []));
    expect(found).toBe(1);
    expect(next.at(-1)!.judges).toEqual(['Justice Inam Ullah Khan']);
    expect(next[0]).toBe(index[0]);
  });
});
