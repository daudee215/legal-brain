// @vitest-environment node
/** The laws and judgments in public/ themselves: faults once found in the committed files must not come back. */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Section = { no: string; title: string; text: string };
const law = (id: string) => (JSON.parse(readFileSync(`public/statutes/full/${id}.json`, 'utf8')) as { sections: Section[] }).sections;
const section = (id: string, no: string) => law(id).find((s) => s.no === no);

describe('the full text of the laws', () => {
  it('gives the current words of a section, not the old ones a footnote quotes', () => {
    expect(section('income-tax-2001', '133')?.text).not.toMatch(/within ninety days of the communication/i);
    expect(section('customs-1969', '196')?.text).toMatch(/^.{0,40}Within|^\(1\)/);
    for (const id of ['income-tax-2001', 'sales-tax-1990', 'customs-1969'])
      for (const s of law(id)) if (/^\d/.test(s.no)) expect(s.text, `${id} ${s.no}`).not.toMatch(/\bread as (?:follows|under)\s*:|LEGAL REFERENCE/i);
  });
  it.each([
    ['crpc-1898', '203B'], ['ppc-1860', '229 337Z 440 462N'], ['family-courts-1964', '4'], ['contract-1872', '141'], ['specific-relief-1877', '27A'], ['tpa-1882', '69A 83'],
    ['succession-1925', '186 189 220 227 248 253 353'], ['ata-1997', '21A 21F'], ['stamp-1899', '32A'], ['peca-2016', '2K'], ['corruption-1947', '5A'], ['punjab-land-revenue-1967', '70A'],
    ['punjab-tenancy-1887', '114A 114B'], ['punjab-adr-2019', '24A'], ['civil-servants-1973', '11B'], ['registration-1908', '70F'], ['customs-1969', '14A 19B 21A 27A 32C 194B 194C 195B 195C 196H 196I 208'],
    ['sales-tax-1990', '30DDDA 30DDDB'], ['elections-2017', '131 190A 232'], ['federal-excise-2005', '45A'], ['punjab-civil-servants-1974', '18A'], ['banking-companies-1962', '43C'],
    ['sindh-rent-1979', '21A 22'], ['sindh-civil-servants-1973', '9A 15 22 23A 23B 23C'], ['urban-rent-1959', '5 12A 13A 13B 15A'], ['income-tax-2001', '4AB'],
  ])('%s has sections %s, each with its own text', (id, nos) => {
    for (const no of nos.split(' ')) {
      const s = section(id, no);
      expect(s?.text.length, no).toBeGreaterThan(100);
      expect(s?.title.length, no).toBeGreaterThan(2);
    }
  });
  it('has every schedule under its own number', () => {
    const schedules = (id: string) => law(id).filter((s) => s.no.startsWith('Sch.')).map((s) => Number(s.no.slice(5)));
    expect(schedules('income-tax-2001')).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]));
    expect(schedules('sales-tax-1990')).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]));
    expect(section('income-tax-2001', 'Sch. 10')?.text).toMatch(/ACTIVE TAXPAYERS/);
    expect(section('income-tax-2001', 'Sch. 15')?.text).toMatch(/Threshold for Economic Transactions/);
  });
  it('no section hides the next one: a heading whose number falls between a section and the one after it', () => {
    const num = (no: string) => { const m = /^(\d+)([A-Z]*)$/.exec(no); return m ? Number(m[1]) * 1e4 + [...m[2]].reduce((n, c) => n * 27 + c.charCodeAt(0) - 64, 0) / 27 ** m[2].length : NaN; };
    for (const file of readdirSync('public/statutes/full')) {
      const id = file.replace('.json', '');
      const s = law(id);
      for (const [k, x] of s.entries()) {
        const from = num(x.no);
        const to = num(s[k + 1]?.no ?? '');
        if (!(to > from)) continue;
        const inside = [...x.text.matchAll(/(?:\. |\] |\n)\[?(\d{1,3}[A-Z]{1,3})\. [A-Z][a-z]+ [a-z]+[^.]{0,80}\.\s?[—–-]/g)].map((m) => m[1]).filter((no) => num(no) > from && num(no) < to);
        expect(inside, `${id} ${x.no}`).toEqual([]);
      }
    }
  });
});

type Row = { id: string; title: string; caseNo: string; date: string; dateKnown: boolean; outcome?: string; judges: string[]; summary: string; statutesCited: string[]; sections?: string[]; file?: string };
const rows = (court: string) => JSON.parse(readFileSync(`public/caselaw/${court}/index.json`, 'utf8')) as Row[];
const row = (id: string) => rows(id.split('-')[0]).find((r) => r.id === id);

describe('the dates of Supreme Court judgments', () => {
  it.each([
    ['sc-c-a-653-2014', '2021-12-30'], ['sc-c-p-l-a-339-k-2017', '2019-05-08'], ['sc-c-p-l-a-1165-2021', '2022-01-03'], ['sc-crl-a-155-2018', '2019-01-10'], ['sc-c-p-2551-2025', '2025-11-14'],
  ])('%s was decided on %s', (id, date) => expect(row(id)).toMatchObject({ date, dateKnown: true }));
  it('none is dated before the year it was filed', () => {
    // The Court's own file name has the year of this one wrong: it is C.M.A. No. 2134 of 2007.
    const early = rows('sc').filter((r) => r.id !== 'sc-c-m-a-2134-2017' && r.date && Number(r.date.slice(0, 4)) < Number(/-((?:19|20)\d\d)(?:-v\d+)?$/.exec(r.id)?.[1] ?? 0));
    expect(early.map((r) => r.id)).toEqual([]);
  });
});

describe('the results of judgments', () => {
  // Each read in full: the words that end the judgment.
  const RESULTS: Record<string, string[]> = {
    Dismissed: [
      'ihc-64205', 'lhc-20214054', 'lhc-20229725', 'lhc-20212465', 'lhc-20201519', 'lhc-20141164', 'lhc-20154802', 'lhc-20124108', 'gbsac-14775722029393460923', 'gbsac-2984716943322569027',
      'phc-11514298451543528872', 'phc-16880403830357307938', 'phc-2839730931643228267', 'phc-16952508704303771025', 'sc-c-p-l-a-2661-2020',
    ],
    'Bail refused': ['lhc-20133900', 'lhc-20135074', 'lhc-20135079', 'lhc-20135115', 'lhc-20123908', 'lhc-20144566', 'lhc-20245566', 'phc-3972057636960145954', 'phc-5313123277857936686', 'sc-crl-p-l-a-520-2020'],
    Allowed: ['sc-c-p-l-a-4725-2018', 'sc-c-p-l-a-396-2017', 'sc-c-p-l-a-1707-2018', 'phc-15430172651163949266', 'lhc-202320', 'lhc-20216087', 'lhc-20172483', 'lhc-20151299', 'gbsac-272398666352276497'],
  };
  const all = new Map(['sc', 'lhc', 'ihc', 'phc', 'gbsac'].flatMap((court) => rows(court).map((r) => [r.id, r.outcome ?? ''] as const)));
  it.each(Object.entries(RESULTS))('%s', (outcome, ids) => expect(ids.filter((id) => all.get(id) !== outcome)).toEqual([]));
  it('a result in part, or one read past an earlier case, is named as it was given', () => {
    const named = {
      'lhc-20235517': 'Partly allowed', 'gbsac-2478759419584590188': 'Partly allowed', 'phc-7384777022840707422': 'Allowed', 'shc-148428': 'Allowed', 'shc-149927': 'Allowed', 'shc-219243': 'Dismissed', 'shc-146701': 'Dismissed',
    };
    for (const [id, outcome] of Object.entries(named)) expect(row(id)?.outcome, id).toBe(outcome);
  });
  it('nothing is shown where the words do not say', () => {
    expect(['sc-c-p-9-2010', 'sc-c-p-l-a-756-l-2013', 'lhc-20255326'].map((id) => all.get(id))).toEqual(['', '', '']);
  });
});

describe('the lists of Case Law', () => {
  const COURTS = ['sc', 'shc', 'lhc', 'ihc', 'phc', 'gbsac'];
  it('Gilgit-Baltistan: the order under appeal is not the date of the judgment', () => {
    expect(row('gbsac-13269925615830859069')).toMatchObject({ date: '2015-10-08', dateKnown: true });
    expect(row('gbsac-13974926585136995210')).toMatchObject({ date: '2010-04-08', dateKnown: true });
    for (const [id, year] of [['gbsac-16206351089997303051', 2014], ['gbsac-8818657640723599402', 2010], ['gbsac-18185931875873716078', 2010], ['gbsac-7619124639244354697', 2010]]) {
      expect(row(id as string)).toMatchObject({ date: `${year}-01-01`, dateKnown: false });
    }
  });
  it('a judge is a person', () => {
    const odd = COURTS.flatMap(rows).filter((r) => r.judges.some((name) => /\b(?:while|was|well|affairs|officio|scheme|aluminum|the|of|to|as|by)\b/i.test(name)));
    expect(odd.map((r) => `${r.id} ${r.judges.join('; ')}`)).toEqual([]);
  });
  it('a judgment on the Income Tax Ordinance of 1979 is not listed under the one of 2001', () => {
    expect(row('sc-c-a-1127-2011')!.statutesCited).not.toContain('income-tax-2001');
    expect(row('sc-c-a-1127-2011')!.sections ?? []).not.toContain('income-tax-2001:61');
  });
  it('where a judgment on the old Ordinance writes no year, it is still the old one', () => {
    for (const id of ['sc-c-a-1590-2006', 'shc-138371', 'shc-122314', 'shc-177910']) {
      expect(row(id)!.statutesCited, id).not.toContain('income-tax-2001');
      expect((row(id)!.sections ?? []).filter((s) => s.startsWith('income-tax')), id).toEqual([]);
    }
  });
  it('no passport number is left where one was removed', () => {
    const text = readFileSync('public/caselaw/shc/shc-153820.json', 'utf8');
    expect(text).not.toMatch(/passport\s+(?:no|number)[.\s:]*[A-Z]{1,2}\s?-?\d{6,7}/i);
    expect(text).toContain('[number removed]');
    expect(row('shc-153820')).toMatchObject({ redacted: true });
  });
});
