import { describe, expect, it } from 'vitest';
import { courts, templates } from '../../src/data/library';
import { caseLabel } from '../../src/lib/caseLabel';
import { DRAFTING } from '../../src/lib/i18n-drafting';
import { caseValues, fillTemplate, templateMatches, titleParties } from '../../src/lib/templates';
import type { Case, TemplateField } from '../../src/types';

const fields: TemplateField[] = [
  { key: 'court', label: 'Court', type: 'text' },
  { key: 'client_name', label: 'Client Name', type: 'text' },
];

describe('fillTemplate', () => {
  it('shows the label in brackets for blank fields', () => {
    expect(fillTemplate('In the court of {{court}}', fields, {})).toBe('In the court of [Court]');
  });
  it('treats whitespace-only as blank', () => {
    expect(fillTemplate('{{client_name}}', fields, { client_name: '   ' })).toBe('[Client Name]');
  });
  it('replaces filled values everywhere', () => {
    expect(fillTemplate('{{court}} / {{court}}', fields, { court: 'Lahore High Court' })).toBe(
      'Lahore High Court / Lahore High Court',
    );
  });
  it('never leaves braces or undefined', () => {
    const out = fillTemplate('{{court}} {{client_name}} {{unknown_key}}', fields, {});
    expect(out).not.toContain('{{');
    expect(out).not.toContain('undefined');
    expect(out).toContain('[unknown_key]');
  });
});

const template = (id: string) => templates.find((t) => t.id === id)!;
const someCase = (title: string, more: Partial<Case> = {}): Case => ({
  id: 'k', chamberId: 'c', caseNo: '12/2026', title, category: 'Criminal', courtId: 'x', judge: '', stage: '', status: 'pending', filedOn: '2026-01-01', clientId: 'p', assignedTo: [], hearings: [], ...more,
});
const court = (id: string) => courts.find((c) => c.id === id)!;
/** The first lines of a built-in template filled from a case. */
const paper = (id: string, title: string, client: string, courtId = 'lhc', judge = '') => {
  const t = template(id);
  return fillTemplate(t.body, t.fields, caseValues(t, someCase(title, { judge }), court(courtId), client, 'Adv. Test'));
};

describe('titles with two parties', () => {
  it.each(['A Khan v. B Bibi', 'A Khan v B Bibi', 'A Khan V. B Bibi', 'A Khan vs B Bibi', 'A Khan Vs. B Bibi', 'A Khan VERSUS B Bibi', 'A Khan v/s B Bibi', ' A  Khan  v.s.  B Bibi ', 'A Khan -Vs- B Bibi', 'A Khan – VERSUS – B Bibi'])('%s', (title) => {
    expect(titleParties(title)).toEqual(['A Khan', 'B Bibi']);
  });
  it('splits at the first one only, and Urdu titles too', () => {
    expect(titleParties('Ali versus Bank v. NAB')).toEqual(['Ali', 'Bank v. NAB']);
    expect(titleParties('محمد عثمان بنام سرکار')).toEqual(['محمد عثمان', 'سرکار']);
    expect(titleParties('Estate of Haji Sahib')).toEqual(['Estate of Haji Sahib']);
    expect(titleParties('Al-Vaseem Traders v. Ali')).toEqual(['Al-Vaseem Traders', 'Ali']);
  });
  it('leaves out a closing note, but not a bracket that belongs to the name', () => {
    expect(titleParties('Fatima Bibi v. Kamran Ali (Maintenance)')).toEqual(['Fatima Bibi', 'Kamran Ali']);
    expect(titleParties('Ali v. Bilal (Application u/s 12(2) CPC)')).toEqual(['Ali', 'Bilal']);
    expect(titleParties('Ali v. Zahid Traders (Pvt)')).toEqual(['Ali', 'Zahid Traders (Pvt)']);
    expect(titleParties('Ali v. Zahid Traders (Private) Limited')).toEqual(['Ali', 'Zahid Traders (Private) Limited']);
  });
});

describe('who files the paper', () => {
  const filed = (id: string, title: string, client: string) => {
    const v = caseValues(template(id), someCase(title), court('lhc'), client, '');
    return [v.petitioner, v.respondents];
  };
  it('the accused, when the State is named first', () => {
    expect(paper('t-bail', 'The State v. Muhammad Usman', 'Muhammad Usman')).toContain('Muhammad Usman  ......... Petitioner\nVERSUS\nThe State  ......... Respondent');
    // Also when the client on record is someone else, such as the father.
    expect(filed('t-bail', 'State v. Muhammad Usman', 'Ghulam Rasool')[0]).toBe('Muhammad Usman');
    expect(filed('t-quashment-561a', 'The State etc. v. Muhammad Usman', '')).toEqual(['Muhammad Usman', 'The State etc.']);
  });
  it('never the accused where the complainant is the one who files', () => {
    for (const title of ['The State v. Muhammad Usman', 'Muhammad Usman v. The State'])
      for (const id of ['t-bail-cancellation', 't-acquittal-appeal-417']) {
        expect(filed(id, title, 'Bashir Ahmad')).toEqual(['Bashir Ahmad', 'Muhammad Usman and The State']);
        expect(filed(id, title, '')).toEqual(['', 'Muhammad Usman and The State']);
      }
  });
  it('our client, when named second', () => {
    expect(filed('t-civil-revision-115', 'Ali Raza v. Bilal Ahmed', 'Bilal Ahmed')).toEqual(['Bilal Ahmed', 'Ali Raza']);
    // A suit keeps its own order of parties.
    expect(caseValues(template('t-ws'), someCase('Ali Raza v. Bilal Ahmed'), court('cjl'), 'Bilal Ahmed', '')).toMatchObject({ plaintiff: 'Ali Raza', defendant: 'Bilal Ahmed' });
  });
  it('otherwise the first named', () => {
    expect(filed('t-writ', 'Ali Raza v. Federation of Pakistan', 'Ali Raza')).toEqual(['Ali Raza', 'Federation of Pakistan']);
    expect(filed('t-writ', 'Ali Raza v. Bilal Ahmed', 'Someone Else')).toEqual(['Ali Raza', 'Bilal Ahmed']);
    expect(filed('t-writ', 'Muhammad Usman v. The State', 'Ghulam Rasool')).toEqual(['Muhammad Usman', 'The State']);
    // State Bank is a party like any other.
    expect(filed('t-writ', 'State Bank of Pakistan v. Ali Raza', 'SBP')).toEqual(['State Bank of Pakistan', 'Ali Raza']);
    expect(filed('t-writ', 'Estate of Haji Sahib', 'Ali Raza')).toEqual(['Ali Raza', '']);
  });
});

describe('the court in the heading', () => {
  const heading = (...a: Parameters<typeof paper>) => paper(...a).split('\n')[0];
  it('a High Court is not "the court of"', () => {
    expect(heading('t-civil-appeal-96', 'A v. B', '')).toBe('IN THE LAHORE HIGH COURT');
    expect(heading('t-bail', 'A v. B', '')).toBe('IN THE LAHORE HIGH COURT');
    const t = template('t-transfer-24');
    for (const typed of ['Lahore High Court', 'the Lahore High Court']) expect(fillTemplate(t.body, t.fields, { court: typed })).toMatch(/^IN (THE|the) Lahore High Court\n/);
    expect(fillTemplate(t.body, t.fields, { court: 'DISTRICT JUDGE, LAHORE' })).toMatch(/^IN THE COURT OF DISTRICT JUDGE, LAHORE\n/);
    // A family suit is not filed in the High Court.
    expect(heading('t-khula', 'A v. B', '')).toBe('IN THE COURT OF [Court], FAMILY COURT');
  });
  it('a district court is named by its judge, or left to fill in', () => {
    expect(heading('t-declaration', 'A v. B', '', 'cjl')).toBe('IN THE COURT OF [Court]');
    expect(heading('t-declaration', 'A v. B', '', 'cjl', 'Civil Judge 1st Class')).toBe('IN THE COURT OF CIVIL JUDGE 1ST CLASS, LAHORE');
    expect(heading('t-khula', 'A v. B', '', 'cjl', 'Judge Family Court-III, Lahore')).toBe('IN THE COURT OF JUDGE FAMILY COURT-III, LAHORE');
    expect(heading('t-khula', 'A v. B', '', 'cjl', 'Civil Judge')).toBe('IN THE COURT OF CIVIL JUDGE, LAHORE, FAMILY COURT');
    // Not the judge the case is to be taken away from.
    expect(heading('t-transfer-24', 'A v. B', '', 'cjl', 'Civil Judge')).toBe('IN THE COURT OF [Court]');
  });
  it("a template of the lawyer's own that names the city after the court", () => {
    const own = (city: string, courtId: string, judge = '') => {
      const t = { fields: [{ key: 'court', label: 'Court', type: 'text' as const }], body: `IN THE COURT OF {{court}}, ${city}` };
      return fillTemplate(t.body, t.fields, caseValues(t, someCase('A v. B', { judge }), court(courtId), '', ''));
    };
    expect(own('LAHORE', 'lhc')).toBe('IN THE LAHORE HIGH COURT, LAHORE');
    expect(own('KARACHI', 'shc')).toBe('IN THE SINDH HIGH COURT, KARACHI');
    expect(own('LAHORE', 'cjl', 'Civil Judge')).toBe('IN THE COURT OF CIVIL JUDGE, LAHORE');
  });
});

describe('dates', () => {
  it('are written as in pleadings, only in date fields', () => {
    const f: TemplateField[] = [{ key: 'd', label: 'Date', type: 'date' }, { key: 'ref', label: 'Ref', type: 'text' }];
    expect(fillTemplate('{{d}} / {{ref}}', f, { d: '2020-03-01', ref: '2020-03-01' })).toBe('01.03.2020 / 2020-03-01');
  });
});

describe('caseLabel', () => {
  it('adds the case number, else the file number, else the court', () => {
    const label = (more: Partial<Case>) => caseLabel(someCase('A v. B', { courtId: 'lhc', ...more }), courts);
    expect(label({ fileNo: '2026/014' })).toBe('A v. B (12/2026)');
    expect(label({ caseNo: '', fileNo: '2026/014' })).toBe('A v. B (2026/014)');
    expect(label({ caseNo: '' })).toBe('A v. B (LHC)');
    expect(label({ caseNo: '', courtId: 'gone' })).toBe('A v. B');
  });
});

describe('the search hint', () => {
  it('gives examples that find something, in both languages', () => {
    for (const hint of Object.values(DRAFTING['draft.searchHint'])) {
      const words = hint.replace(/^.*?(?:e\.g\.|مثلاً)/, '').split(/[,،]/).map((w) => w.trim());
      expect(words.length).toBeGreaterThan(2);
      for (const w of words) expect(templates.some((t) => templateMatches(t, w, '')), w).toBe(true);
    }
    expect(DRAFTING['draft.searchHint'].ur).not.toContain('انگریزی');
  });
});
