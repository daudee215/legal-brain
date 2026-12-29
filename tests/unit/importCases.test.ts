import { beforeEach, describe, expect, it } from 'vitest';
import { samplePractice as seed, loadSamplePractice } from '../fixtures/samplePractice';
import { courts as shipped } from '../../src/data/courts';
import { todayKey } from '../../src/lib/dates';
import { type Cell, findCourt, guessMapping, type Mapping, matchCategory, matchCourt, parseCsv, parseDate, planImport, type PlanOptions, runImport } from '../../src/lib/importCases';
import { addCase, addClient } from '../../src/lib/mutations';
import * as store from '../../src/lib/store';
import { getDb } from '../../src/lib/store';

const COLS: Mapping = { title: 0, caseNo: 1, court: 2, category: 3, filedOn: -1, nextHearing: 4, client: 5, clientPhone: 6 };
const TODAY = '2026-12-26';
/** Plan rows of [title, case no., court, category, next date, client, phone]. */
const plan = (rows: Cell[][], opts: PlanOptions = {}) => planImport(rows, COLS, shipped, { today: TODAY, ...opts });
/** Plan a file whose rows differ only in the next date. */
const withDates = (dates: Cell[], opts?: PlanOptions) => plan(dates.map((d, i) => [`P${i} v. R${i}`, '', 'LHC', '', d]), opts);

describe('parseCsv', () => {
  it('handles quoted commas, escaped quotes, CRLF, BOM and blank lines', () => {
    const csv = '﻿Title,Case no.,Client\r\n"Usman v. State, Lahore",Crl. 1/2026,"Ali ""Bhai"" Raza"\r\n\r\nB v. C,2/2026,\n';
    expect(parseCsv(csv)).toEqual([
      ['Title', 'Case no.', 'Client'],
      ['Usman v. State, Lahore', 'Crl. 1/2026', 'Ali "Bhai" Raza'],
      ['B v. C', '2/2026', ''],
    ]);
  });
  it('keeps newlines inside quotes', () => {
    expect(parseCsv('a,"line1\nline2"')).toEqual([['a', 'line1\nline2']]);
  });
  it('a stray quote mark inside a cell is text, and does not swallow the rows after it', () => {
    expect(parseCsv('Title,No\n5" pipe matter,1/2026\nA v. B,2/2026\n"C v. D, Lahore",3/2026')).toEqual([
      ['Title', 'No'],
      ['5" pipe matter', '1/2026'],
      ['A v. B', '2/2026'],
      ['C v. D, Lahore', '3/2026'],
    ]);
  });
  it('a quote that never closes is text too', () => {
    expect(parseCsv('Title,No\n"Big Shop v. X,1/2026\nA v. B,2/2026')).toEqual([
      ['Title', 'No'],
      ['"Big Shop v. X', '1/2026'],
      ['A v. B', '2/2026'],
    ]);
  });
  it('a stray quote at the start of a cell does not join it to the next quoted cell', () => {
    expect(parseCsv('Title,No\n"5 inch pipe,1/2026\n"C v. D, Lahore",3/2026\nX v. Y,4/2026')).toEqual([
      ['Title', 'No'],
      ['"5 inch pipe', '1/2026'],
      ['C v. D, Lahore', '3/2026'],
      ['X v. Y', '4/2026'],
    ]);
    expect(parseCsv('"a" ,"",  "b"\r\n"c"')).toEqual([['a', '', 'b'], ['c']]);
  });
});

describe('parseDate', () => {
  it('reads ISO', () => expect(parseDate('2026-12-01')).toBe('2026-12-01'));
  it('reads dd/mm/yyyy (day first)', () => {
    expect(parseDate('01/12/2026')).toBe('2026-12-01');
    expect(parseDate('13-1-2027')).toBe('2027-01-13');
    expect(parseDate('5.3.26')).toBe('2026-03-05');
  });
  it('reads "1 Dec 2026" and "Dec 1, 2026"', () => {
    expect(parseDate('1 Dec 2026')).toBe('2026-12-01');
    expect(parseDate('1st December 2026')).toBe('2026-12-01');
    expect(parseDate('Dec 1, 2026')).toBe('2026-12-01');
  });
  it('reads Excel dates and serials', () => {
    expect(parseDate(new Date(Date.UTC(2026, 11, 1)))).toBe('2026-12-01');
    expect(parseDate(46357)).toBe('2026-12-01');
  });
  it('reads a date followed by a time or a note, or led by a weekday', () => {
    for (const s of [
      '15/12/2026 09:30', '15.12.2026 9:30', '15-12-2026 (Evidence)', 'Mon 15-12-2026', '15/Dec/2026', '2026/12/15', '15 / 12 / 2026',
      'Tuesday, December 15, 2026', 'Tuesday, 15 December 2026', '۱۵/۱۲/۲۰۲۶', '15 December 2026 10:00 AM', '15-12-2026.', '15-12-2026 (10.30 am)', '15th of December, 2026',
      '15 December 2026 (Tuesday)', '2026-12-15T00:00:00.000Z',
    ])
      expect(parseDate(s), s).toBe('2026-12-15');
  });
  it('still reads a month that is spelt a little wrong', () => {
    expect(parseDate('15 Febuary 2027')).toBe('2027-02-15');
    expect(parseDate('5-Septmber-2027')).toBe('2027-09-05');
    expect(parseDate('Febuary 5, 2027')).toBe('2027-02-05');
  });
  it('does not guess when a cell holds two dates, or a date is only part of what is written', () => {
    for (const s of ['15-12-2026 to 18-12-2026', '15-12-2026 & 18 Dec', '15-12-2026 / 18', '15-12-2026 to 18', '15-12-2026 adjourned from 01-12-2026', '15-12-2026-18', 'after 15-12-2026', '15 Decided 2026'])
      expect(parseDate(s), s).toBeUndefined();
  });
  it('rejects nonsense', () => {
    expect(parseDate('31/02/2026')).toBeUndefined();
    expect(parseDate('soon')).toBeUndefined();
    expect(parseDate('')).toBeUndefined();
  });
});

describe('mapping and matching', () => {
  it('guesses columns by header name', () => {
    const m = guessMapping(['Sr', 'Case Title', 'Case No', 'Court', 'Type', 'Next Date', 'Client Name', 'Client Phone']);
    expect(m).toEqual({ title: 1, caseNo: 2, court: 3, category: 4, filedOn: -1, nextHearing: 5, client: 6, clientPhone: 7 });
  });
  it('never takes a past date for the next hearing when the file has the next one', () => {
    const picked = (...h: string[]) => h[guessMapping(h).nextHearing] ?? null;
    expect(picked('Previous Date', 'Case Title', 'Court', 'Purpose', 'Next Date')).toBe('Next Date');
    expect(picked('Case Title', 'Case No', 'Date of Institution', 'Next Date of Hearing', 'Client Name')).toBe('Next Date of Hearing');
    expect(picked('Title', 'Filing Date', 'Next Hearing')).toBe('Next Hearing');
    expect(picked('Title', 'Last hearing', 'Next hearing')).toBe('Next hearing');
    expect(picked('Title', 'Date', 'Next Date')).toBe('Next Date');
    expect(picked('Title', 'Prev. Date', 'Next date / order')).toBe('Next date / order');
    expect(picked('Title', 'Adjourned from (date)', 'Next')).toBe('Next');
    // no "next": a heading that says hearing, then the only date there is
    expect(picked('Title', 'Date of Institution', 'Date of hearing')).toBe('Date of hearing');
    expect(picked('Title', 'Filing Date', 'Date')).toBe('Date');
    // a "next" column that holds no dates never takes the place of the hearing date
    expect(picked('Title', 'Next Proceedings', 'Date of hearing')).toBe('Date of hearing');
    expect(picked('Title', 'Next Court', 'Hearing Date')).toBe('Hearing Date');
    expect(picked('Title', 'Date of Judgment')).toBeNull();
    // only past dates, or several that could be it: left for the lawyer to choose
    expect(picked('Title', 'Previous Date', 'Decided on (date)')).toBeNull();
    expect(picked('Title', 'Date 1', 'Date 2')).toBeNull();
  });
  it('takes a filing or institution date for the filing date only', () => {
    const picked = (...h: string[]) => h[guessMapping(h).filedOn] ?? null;
    for (const s of ['Filing Date', 'Filed on', 'Filed', 'Date of Institution', 'Instituted on']) expect(picked('Title', s, 'Next Date'), s).toBe(s);
    for (const s of ['Filed by', 'Institution No.', 'File No', 'Year of filing', 'Date', 'Profile']) expect(picked('Title', s, 'Next Date'), s).toBeNull();
    expect(guessMapping(['Title', 'Filing Date']).nextHearing).toBe(-1);
  });
  it('files High Court and Supreme Court cases under that court, whatever order the words are in', () => {
    const at = (s: string) => {
      const g = findCourt(s, shipped);
      return g.sure ? g.court?.id : `? ${g.court?.id}`;
    };
    expect(at('High Court Lahore')).toBe('lhc');
    expect(at('High Court, Islamabad')).toBe('ihc');
    expect(at('High Court Multan Bench')).toBe('lhc');
    expect(at('LHC Multan Bench')).toBe('lhc');
    expect(at('L.H.C. Rawalpindi Bench')).toBe('lhc');
    expect(at('Lahore High Court, Rawalpindi Bench')).toBe('lhc');
    expect(at('High Court of Sindh, Karachi')).toBe('shc');
    expect(at('High Court Sukkur')).toBe('shc');
    expect(at('High Court Peshawar')).toBe('phc');
    expect(at('PHC Abbottabad Bench')).toBe('phc-abbottabad');
    expect(at('Peshawar High Court (Abbottabad)')).toBe('phc-abbottabad');
    expect(at('Peshawar High Court D.I.Khan Bench')).toBe('phc-dikhan');
    expect(at('Supreme Court Islamabad')).toBe('sc');
    expect(at('Supreme Court, Lahore Registry')).toBe('sc');
    // not in the list, or not said which one: never another High Court
    for (const s of ['High Court', 'Balochistan High Court', 'High Court of Balochistan, Quetta', 'AJK High Court', 'Supreme Appellate Court Gilgit-Baltistan']) expect(at(s), s).toBe('? cjl');
  });
  it('a name that fits many courts is not recognised, and says so', () => {
    const at = (s: string) => {
      const g = findCourt(s, shipped);
      return g.sure ? g.court?.id : `? ${g.court?.id}`;
    };
    for (const s of ['Sessions Court', 'District Court', 'District Courts', 'Civil Court', '', 'Labour Court No. 2']) expect(at(s), s).toBe('? cjl');
    expect(at('Sessions Court Rawalpindi')).toBe('pb-rawalpindi');
    expect(at('Civil Judge Lahore')).toBe('cjl');
    expect(at('Addl. District & Sessions Judge Lahore')).toBe('pb-lahore');
    expect(at('Civil Court Multan')).toBe('pb-multan');
    expect(at('Sessions Judge Karachi East')).toBe('karachi-east-district');
    expect(at('Malir Courts')).toBe('karachi-malir-district');
    expect(at('ICT West')).toBe('ict-west');
    // the city is right but the court is not one of ours: offered, and marked
    expect(at('Banking Court Lahore')).toBe('? cjl');
    expect(at('City Courts Karachi')).toMatch(/^\? karachi-/);
  });
  it('matches courts by short name or name, falling back to a district court', () => {
    expect(matchCourt('LHC', seed.courts)?.id).toBe('lhc');
    expect(matchCourt('islamabad high court', seed.courts)?.id).toBe('ihc');
    expect(matchCourt('Somewhere else', seed.courts)?.level).toBe('District');
    expect(matchCourt('', seed.courts)?.level).toBe('District');
  });
  it('matches categories', () => {
    expect(matchCategory('family')).toBe('Family');
    expect(matchCategory('Crl. Misc.')).toBe('Criminal');
    expect(matchCategory('')).toBe('Civil');
  });
});

describe('runImport', () => {
  beforeEach(() => {
    window.localStorage.clear();
    loadSamplePractice({ empty: true });
  });
  it('creates clients once and cases linked to them', () => {
    const rows = [
      ['A v. B', '1/2026', 'LHC', 'Civil', '01/12/2026', 'Ali Raza', '0300'],
      ['A v. C', '2/2026', 'IHC', 'Family', '', 'ali raza', ''],
      ['', '3/2026', '', '', '', '', ''],
    ];
    const plan = planImport(rows, COLS, getDb().courts);
    expect(plan.skipped).toEqual(['3/2026']);
    expect(plan.rows[0].nextHearing).toBe('2026-12-01');
    const s = runImport(plan.rows);
    expect(s).toEqual({ cases: 2, newClients: 1, existingClients: 0 });
    const db = getDb();
    expect(db.clients).toHaveLength(1);
    expect(db.clients[0].caseIds).toHaveLength(2);
    expect(db.cases.map((c) => c.courtId)).toEqual(['lhc', 'ihc']);
    expect(db.cases[0].nextHearing).toBe('2026-12-01T09:00:00+05:00');
  });
});

describe('filing dates', () => {
  beforeEach(() => {
    window.localStorage.clear();
    loadSamplePractice({ empty: true });
  });
  /** Rows of [title, next date, filing date]. */
  const go = (rows: Cell[][]) => planImport(rows, { ...COLS, caseNo: -1, court: -1, category: -1, client: -1, clientPhone: -1, nextHearing: 1, filedOn: 2 }, shipped, { today: TODAY });

  it('a filing date in the file becomes the case’s own, with a file number of that year', () => {
    const p = go([['A v. B', '10/01/2027', '15/03/2024'], ['C v. D', '', '5/1/98'], ['E v. F', '', ''], ['G v. H', '', '1/4/2024']]);
    runImport(p.rows);
    const { cases } = getDb();
    const year = todayKey().slice(0, 4);
    expect(cases.map((c) => [c.filedOn, c.filedOnUnknown, c.fileNo])).toEqual([
      ['2024-03-15', undefined, '2024/001'],
      ['1998-01-05', undefined, '1998/001'],
      [todayKey(), true, `${year}/001`],
      ['2024-04-01', undefined, '2024/002'],
    ]);
  });
  it('one that cannot be read, or is still to come, is listed and the case has none', () => {
    const p = go([['A v. B', '', '15-3-2207'], ['C v. D', '', 2024], ['E v. F', '', '15/03/2027'], ['G v. H', '', 'not known'], ['I v. J', '', '-']]);
    expect(p.rows.every((r) => r.filedOn === undefined)).toBe(true);
    expect(p.filedUnread.map((u) => u.text)).toEqual(['15-3-2207', '2024', '15/03/2027', 'not known']);
  });
  it('how dates are written is judged from both columns', () => {
    const p = go([['A v. B', '2/5/2027', '1/15/2024']]);
    expect(p.dates.order).toBe('mdy');
    expect(p.rows[0]).toMatchObject({ nextHearing: '2027-02-05', filedOn: '2024-01-15' });
    expect(go([['A v. B', '15/1/2027', '1/15/2024']]).dates.mixed).toBe(true);
  });
});

describe('one bad row', () => {
  beforeEach(() => {
    window.localStorage.clear();
    loadSamplePractice({ empty: true });
  });
  it('a date that cannot be right never stops the import: the case goes in without it, and is named', () => {
    const p = plan([['A v. B', '1/2026', 'LHC', '', '5-1-2027'], ['C v. D', '2/2026', 'LHC', '', '5-1-2207'], ['E v. F', '3/2026', 'LHC', '', '6-1-2027'], ['', '4/2026', 'LHC', '', '7-1-2027']]);
    runImport(p.rows);
    expect(getDb().cases.map((c) => [c.title, c.nextHearing?.slice(0, 10)])).toEqual([['A v. B', '2027-01-05'], ['C v. D', undefined], ['E v. F', '2027-01-06']]);
    expect(p.unread).toEqual([{ title: 'C v. D', text: '5-1-2207' }]);
    expect(p.skipped).toEqual(['4/2026 · LHC · 7-1-2027']);
  });
  it('a real Excel date in an impossible year is named too, not lost', () => {
    const far = new Date(Date.UTC(2207, 0, 5));
    expect(plan([['C v. D', '2/2026', 'LHC', '', far]]).unread).toEqual([{ title: 'C v. D', text: '2207-01-05' }]);
    expect(planImport([['C v. D', far]], { ...COLS, caseNo: -1, court: -1, category: -1, nextHearing: -1, client: -1, clientPhone: -1, filedOn: 1 }, shipped, { today: TODAY }).filedUnread).toEqual([{ title: 'C v. D', text: '2207-01-05' }]);
  });
});

describe('planImport: next dates', () => {
  it('lists every row whose next date could not be read, with what was written', () => {
    const p = withDates(['15/12/2027 09:30', '15-12-2026 to 18-12-2026', 'Decided', '', '31/02/2027', '-', 'Decided', 2026, '15/12/2062']);
    expect(p.rows.map((r) => r.nextHearing)).toEqual(['2027-12-15', undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
    expect(p.unread).toEqual([
      { title: 'P1 v. R1', text: '15-12-2026 to 18-12-2026' },
      { title: 'P4 v. R4', text: '31/02/2027' },
      // a cell holding just a year is an Excel day number in 1905, and 2062 is a slip for 2026
      { title: 'P7 v. R7', text: '2026' },
      { title: 'P8 v. R8', text: '15/12/2062' },
    ]);
    expect(p.rows[1].dateText).toBe('15-12-2026 to 18-12-2026');
    // words are information, not faults
    expect(p.words).toEqual([
      { text: 'Decided', n: 2 },
      { text: '-', n: 1 },
    ]);
  });
  it('a file whose dates can only be month-first is read month-first throughout, and says so', () => {
    const p = withDates(['2/5/2027', '1/15/2027', '12/5/2027']);
    expect(p.dates).toMatchObject({ order: 'mdy', mixed: false });
    expect(p.rows.map((r) => r.nextHearing)).toEqual(['2027-02-05', '2027-01-15', '2027-12-05']);
    expect(p.unread).toEqual([]);
    expect(withDates(['2/5/2027', '12/5/2027']).dates).toMatchObject({ order: 'dmy', mixed: false });
    expect(withDates(['2/5/2027', '12/5/2027']).rows[0].nextHearing).toBe('2027-05-02');
  });
  it('asks when some dates fit only one order and some only the other', () => {
    const p = withDates(['1/15/2027', '15/1/2027', '2/5/2027']);
    expect(p.dates).toMatchObject({ order: 'dmy', mixed: true });
    expect(p.unread.map((u) => u.text)).toEqual(['1/15/2027']);
    expect(withDates(['1/15/2027', '15/1/2027', '2/5/2027'], { order: 'mdy' }).unread.map((u) => u.text)).toEqual(['15/1/2027']);
  });
  it('warns when Excel may have swapped day and month: text dates past the 12th beside real dates that never are', () => {
    const real = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
    expect(withDates(['15/12/2027', real(2027, 5, 12), real(2027, 1, 3)]).dates.swapped).toBe(true);
    expect(withDates(['15/12/2027', real(2027, 5, 25), real(2027, 1, 3)]).dates.swapped).toBe(false);
    expect(withDates([real(2027, 5, 12), real(2027, 1, 3)]).dates.swapped).toBe(false);
  });
  it('counts the dates that have already passed', () => {
    expect(withDates(['1/12/2026', '2/12/2026', '26/12/2026', '3/1/2027']).dates).toMatchObject({ read: 4, past: 2 });
  });
});

describe('planImport: case numbers and courts', () => {
  it('puts back a case number Excel turned into a month, and marks one it cannot', () => {
    const p = plan([
      ['A v. B', new Date(Date.UTC(2026, 4, 1))],
      ['C v. D', 'May-26'],
      ['E v. F', new Date(Date.UTC(2026, 4, 12))],
      ['G v. H', 'W.P. 5/2026'],
    ]);
    expect(p.rows.map((r) => r.caseNo)).toEqual(['5/2026', '5/2026', '2026-05-12', 'W.P. 5/2026']);
    expect(p.caseNos).toEqual([
      { title: 'A v. B', caseNo: '5/2026', fixed: true },
      { title: 'C v. D', caseNo: '5/2026', fixed: true },
      { title: 'E v. F', caseNo: '2026-05-12', fixed: false },
    ]);
  });
  it('reads the short year Excel leaves as a year that can have been', () => {
    const p = plan([['A v. B', 'May-98'], ['C v. D', 'Jan-05'], ['E v. F', '1-May-26']]);
    expect(p.caseNos.map((c) => [c.caseNo, c.fixed])).toEqual([['5/1998', true], ['1/2005', true], ['1-May-26', false]]);
  });
  it('lists each court name once with the court chosen, the doubtful ones first, and takes the lawyer\'s choice', () => {
    const rows = [['A v. B', '', 'LHC'], ['C v. D', '', 'Labour Court'], ['E v. F', '', 'labour court '], ['G v. H', '', '']];
    const p = plan(rows);
    expect(p.courts).toEqual([
      { key: 'labour court', text: 'Labour Court', courtId: 'cjl', sure: false, n: 2 },
      { key: '', text: '', courtId: 'cjl', sure: false, n: 1 },
      { key: 'lhc', text: 'LHC', courtId: 'lhc', sure: true, n: 1 },
    ]);
    const q = plan(rows, { courtFor: { 'labour court': 'pb-lahore' } });
    expect(q.rows.map((r) => r.courtId)).toEqual(['lhc', 'pb-lahore', 'pb-lahore', 'cjl']);
    expect(q.courts[0]).toMatchObject({ key: 'labour court', courtId: 'pb-lahore', sure: false });
  });
});

describe('importing clients', () => {
  beforeEach(() => {
    window.localStorage.clear();
    loadSamplePractice({ empty: true });
  });
  const row = (title: string, client: string, phone: Cell = '') => [title, '', 'LHC', '', '', client, phone];
  const go = (rows: Cell[][]) => {
    const p = plan(rows, { clients: getDb().clients, cases: getDb().cases });
    return { p, s: runImport(p.rows) };
  };
  const clientOf = (title: string) => {
    const db = getDb();
    const c = db.cases.find((x) => x.title === title)!;
    return db.clients.find((x) => x.id === c.clientId);
  };

  it('two clients with one name and different phones stay two clients, each with their own number', () => {
    const { p, s } = go([row('A v. B', 'Muhammad Akram', '0300-1111111'), row('C v. D', 'Muhammad Akram', '0333-2222222'), row('E v. F', 'muhammad  akram', '+92 300 1111111')]);
    expect(p.clients.separate).toEqual(['Muhammad Akram']);
    expect(s.newClients).toBe(2);
    expect(clientOf('A v. B')?.phone).toBe('0300-1111111');
    expect(clientOf('C v. D')?.phone).toBe('0333-2222222');
    expect(clientOf('E v. F')?.id).toBe(clientOf('A v. B')?.id);
  });
  it('a row with no phone is not given to one of several people with that name', () => {
    const { p } = go([row('X v. Y', 'Muhammad Akram'), row('A v. B', 'Muhammad Akram', '0300-1111111'), row('C v. D', 'Muhammad Akram', '0333-2222222')]);
    expect(p.clients.unsure).toEqual([{ title: 'X v. Y', name: 'Muhammad Akram' }]);
    expect(clientOf('X v. Y')).toBeUndefined();
    expect(getDb().clients).toHaveLength(2);
  });
  it('joins a client already in the app when the phone agrees or one side has none, and fills in a missing phone', () => {
    const old = addClient({ name: 'Ali Raza' });
    const { p, s } = go([row('A v. B', 'ali raza', '0300-1111111'), row('C v. D', 'Ali Raza', '0300 1111111')]);
    expect(s).toMatchObject({ newClients: 0, existingClients: 1 });
    expect(p.clients.joined).toEqual(['Ali Raza']);
    expect(getDb().clients).toHaveLength(1);
    expect(getDb().clients[0]).toMatchObject({ id: old.id, phone: '0300-1111111' });
    expect(getDb().clients[0].caseIds).toHaveLength(2);
  });
  it('a new row with another number than the client already in the app makes a new client', () => {
    const old = addClient({ name: 'Ali Raza', phone: '0300-1111111' });
    const { p } = go([row('A v. B', 'Ali Raza', '0333-2222222')]);
    expect(p.clients.separate).toEqual(['Ali Raza']);
    expect(getDb().clients.find((c) => c.id === old.id)?.caseIds).toEqual([]);
    expect(clientOf('A v. B')?.phone).toBe('0333-2222222');
  });
  it('two numbers WhatsApp cannot use are still two numbers', () => {
    go([row('A v. B', 'John Smith', '+44 20 7946 0001'), row('C v. D', 'John Smith', '+44 20 7946 0002')]);
    expect(getDb().clients).toHaveLength(2);
  });
});

describe('importing the same register again', () => {
  beforeEach(() => {
    window.localStorage.clear();
    loadSamplePractice({ empty: true });
  });
  const open = (rows: Cell[][], opts: PlanOptions = {}) => plan(rows, { clients: getDb().clients, cases: getDb().cases, ...opts });
  const REG: Cell[][] = [
    ['Akram v. Bilal', 'Suit 5/2026', 'Civil Judge Lahore', '', '10/01/2027', 'Akram'],
    ['Aslam v. The State', 'Crl. Misc. 77-B/2026', 'LHC', '', '11/01/2027', 'Aslam'],
    ['Estate of Karim', '', 'LHC', '', '', ''],
  ];

  it('finds the cases already there and leaves them out', () => {
    runImport(open(REG).rows);
    const p = open([...REG, ['Zahid v. Umar', 'Suit 9/2026', 'Civil Judge Lahore', '', '12/01/2027', 'Zahid']]);
    expect(p.already.map((a) => a.title)).toEqual(['Akram v. Bilal', 'Aslam v. The State', 'Estate of Karim']);
    expect(p.rows.map((r) => r.title)).toEqual(['Zahid v. Umar']);
    runImport(p.rows);
    expect(getDb().cases).toHaveLength(4);
    // unless the lawyer says they are different cases
    expect(open(REG, { keepDuplicates: true }).rows).toHaveLength(3);
  });
  it('the same number in one court is another case when the parties or the case type differ', () => {
    runImport(open(REG).rows);
    const p = open([
      ['Naveed v. Bilal', '5/2026', 'Civil Judge Lahore'],
      ['Muhammad Akram v. Bilal', 'Suit 5/2026', 'LHC'],
      ['Akram v. Bilal', 'Execution 5/2026', 'Civil Judge Lahore'],
    ]);
    expect(p.already).toEqual([]);
    expect(p.rows).toHaveLength(3);
  });
  it('the same case written a little differently is still found', () => {
    runImport(open(REG).rows);
    expect(open([['Muhammad Akram V/S Bilal etc.', 'Suit No. 5 of 2026', 'Civil Judge Lahore']]).already).toHaveLength(1);
  });
  it('a case whose court was put right in the app is still found when the file does not name a court we know', () => {
    const file: Cell[][] = [['Akram v. Bilal', 'Suit 5/2026', 'Family Court', '', '10/01/2027']];
    runImport(open(file, { courtFor: { 'family court': 'pb-lahore' } }).rows);
    expect(getDb().cases[0].courtId).toBe('pb-lahore');
    const p = open(file);
    expect(p.rows).toEqual([]);
    expect(p.already.map((a) => a.title)).toEqual(['Akram v. Bilal']);
    // a court the lawyer has chosen, or the file names, still tells two cases apart
    expect(open(file, { courtFor: { 'family court': 'cjl' } }).rows).toHaveLength(1);
    expect(open([['Akram v. Bilal', 'Suit 5/2026', 'Civil Court Multan']]).rows).toHaveLength(1);
  });
  it('5-A and 5-B of one year are two cases', () => {
    runImport(open([['Akram v. Bilal', '5-A/2026', 'LHC']]).rows);
    expect(open([['Akram v. Bilal', '5-B/2026', 'LHC']]).already).toEqual([]);
  });
  it('a different next date is shown, and changed only when asked', () => {
    runImport(open(REG).rows);
    const again = REG.map((r) => [...r]);
    again[0][4] = '20/01/2027';
    again[1][4] = '01/12/2026'; // a date that has passed never replaces the one in the app
    const p = open(again);
    expect(p.already.map((a) => [a.had, a.date, a.newer])).toEqual([
      ['2027-01-10', '2027-01-20', true],
      ['2027-01-11', '2026-12-01', false],
      [undefined, undefined, false],
    ]);
    runImport(p.rows);
    expect(getDb().cases[0].nextHearing).toBe('2027-01-10T09:00:00+05:00');
    runImport(p.rows, p.already.filter((a) => a.newer));
    expect(getDb().cases.map((c) => c.nextHearing)).toEqual(['2027-01-20T09:00:00+05:00', '2027-01-11T09:00:00+05:00', undefined]);
  });
  it('several rows for one case make one case, with the latest date', () => {
    const p = open([
      ['Akram v. Bilal', 'Suit 5/2026', 'LHC', '', '10/01/2027'],
      ['Akram v. Bilal', 'Suit 5/2026', 'LHC', '', '20/02/2027', 'Akram', '0300-1111111'],
      ['Akram v. Bilal', 'Suit 5/2026', 'LHC', '', '15/01/2027'],
    ]);
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({ nextHearing: '2027-02-20', clientName: 'Akram', clientPhone: '0300-1111111' });
    expect(p.repeats).toHaveLength(2);
  });
});

describe('a large import', () => {
  beforeEach(() => {
    window.localStorage.clear();
    loadSamplePractice({ empty: true });
  });
  const big = (n: number): Cell[][] => Array.from({ length: n }, (_, i) => [`Party${i} v. Other${i}`, `Suit ${i + 1}/2026`, 'LHC', 'Civil', '10/01/2027', `Party${i}`, '']);

  it('is saved once, in one piece, with file numbers in order', () => {
    let saves = 0;
    const off = store.subscribe(() => saves++);
    runImport(plan(big(300)).rows);
    off();
    expect(saves).toBe(1);
    const year = todayKey().slice(0, 4);
    expect(getDb().cases).toHaveLength(300);
    expect([0, 1, 299].map((i) => getDb().cases[i].fileNo)).toEqual([`${year}/001`, `${year}/002`, `${year}/300`]);
    expect(getDb().clients.every((c) => c.caseIds.length === 1)).toBe(true);
  });
  it('leaves nothing behind when it cannot be saved', () => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
    try {
      expect(() => runImport(plan(big(20)).rows)).toThrow(/storage space/);
    } finally {
      Storage.prototype.setItem = set;
    }
    expect(getDb().cases).toHaveLength(0);
    expect(getDb().clients).toHaveLength(0);
  });
  it('makes the same case and client as the add-case and add-client forms', () => {
    runImport(plan([['A v. B', '1/2026', 'LHC', 'Civil', '10/01/2027', 'Ali', '0300-1111111']]).rows);
    const client = addClient({ name: 'Ali', phone: '0300-1111111' });
    addCase({ title: 'A v. B', caseNo: '1/2026', category: 'Civil', courtId: 'lhc', clientId: client.id, nextHearing: '2027-01-10T09:00:00+05:00' });
    const { cases, clients } = getDb();
    const strip = <T extends object>(x: T, ...own: (keyof T)[]) => Object.fromEntries(Object.entries(x).filter(([k]) => !own.includes(k as keyof T)));
    expect(strip(cases[0], 'id', 'clientId', 'fileNo')).toEqual(strip(cases[1], 'id', 'clientId', 'fileNo'));
    expect(strip(clients[0], 'id', 'caseIds')).toEqual(strip(clients[1], 'id', 'caseIds'));
  });
});
