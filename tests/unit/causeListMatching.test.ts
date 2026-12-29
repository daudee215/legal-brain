import { beforeEach, describe, expect, it } from 'vitest';
import { courtOfList, listDays, matchCauseList, matchEntries, ownRows, parseCaseNo, partyTokens, replacedDate, sameCaseNo, saveCauseListHits, type CauseListHit } from '../../src/lib/causeList';
import { addDays, pktDateKey, todayKey } from '../../src/lib/dates';
import { addCase, recordOutcome } from '../../src/lib/mutations';
import { getDb, updateDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

const MALIR = 'karachi-malir-district';

describe('one number, several cases (district courts)', () => {
  const magistrate = { bench: 'Judicial Magistrate-IX, Karachi (Malir)', srNo: 22, caseNo: 'PPC 452/2026', title: 'The State v. Kashif Mehmood son of Rafiq' };
  const sessions = { bench: 'IV-Additional Sessions Judge, Karachi (Malir)', srNo: 3, caseNo: 'PPC 452/2026', title: 'The State v. Naveed Jokhio son of Sattar' };
  const mine = { id: 'mine', caseNo: 'PPC 452/2026', title: 'State v. Kashif Mehmood', courtId: MALIR };

  it('takes the row whose parties agree, not the first with the number', () => {
    expect(matchEntries([sessions, magistrate], [mine])).toEqual([expect.objectContaining({ kind: 'matched', srNo: 22, bench: magistrate.bench })]);
  });

  it('asks instead of matching when the only row with the number is a stranger’s', () => {
    expect(matchEntries([sessions], [mine])).toEqual([expect.objectContaining({ kind: 'possible', sameNo: true, srNo: 3 })]);
  });

  it('a shared first name such as Muhammad is not enough', () => {
    const row = { srNo: 5, caseNo: 'PPC 7/2026', title: 'The State v. Muhammad Asif' };
    expect(matchEntries([row], [{ id: 'm', caseNo: 'PPC 7/2026', title: 'State v. Muhammad Usman', courtId: MALIR }])[0].kind).toBe('possible');
    expect(matchEntries([row], [{ id: 'm', caseNo: 'PPC 7/2026', title: 'State v. Mohd Asif', courtId: MALIR }])[0].kind).toBe('matched');
  });

  it('compares both parties: the same company against two people is two cases', () => {
    const a = { srNo: 1, caseNo: 'Rent Case 9/2026', title: 'Bano Rizvi v. K-Electric Ltd' };
    const b = { srNo: 2, caseNo: 'Rent Case 9/2026', title: 'Asghar Memon v. K-Electric Ltd' };
    const c = (title: string) => [{ id: 'c', caseNo: 'Rent Case 9/2026', title, courtId: MALIR }];
    expect(matchEntries([a, b], c('Asghar Memon v. K-Electric'))[0]).toMatchObject({ kind: 'matched', srNo: 2 });
    expect(matchEntries([a, b], c('Azghar Memmon v. K-Electric'))[0].kind).toBe('possible');
  });

  it('a title that cannot be compared (typed in Urdu) needs the same judge', () => {
    const c = (judge?: string) => [{ id: 'c', caseNo: 'PPC 452/2026', title: 'سرکار بنام کاشف', courtId: MALIR, judge }];
    expect(matchEntries([sessions, magistrate], c('Judicial Magistrate IX'))[0]).toMatchObject({ kind: 'matched', srNo: 22 });
    expect(matchEntries([sessions, magistrate], c())[0].kind).toBe('possible');
  });

  it('keeps a high court match when names are spelled differently, but asks when two cases share the number', () => {
    const c = [{ id: 'h', caseNo: 'W.P. 10/2026', title: 'Shoib v. CDA', courtId: 'ihc' }];
    expect(matchEntries([{ srNo: 1, caseNo: 'W.P. 10/2026', title: 'Shoaib v. Capital Development Authority' }], c)[0].kind).toBe('matched');
    expect(
      matchEntries(
        [
          { srNo: 1, caseNo: 'W.P. 10/2026', title: 'Rahim v. Karim' },
          { srNo: 2, caseNo: 'W.P. 10/2026', title: 'Zubair v. Tariq' },
        ],
        c,
      )[0].kind,
    ).toBe('possible');
  });

  it('Lahore has four seats with their own numbers in one list, so other names there are asked about', () => {
    const c = [{ id: 'l', caseNo: 'W.P. 10/2026', title: 'Shoaib Aslam v. LDA', courtId: 'lhc' }];
    const row = (title?: string) => [{ srNo: 1, caseNo: 'Writ Petition 10/2026', title, bench: 'Mr. Justice X (Multan)' }];
    expect(matchEntries(row('Rahim Bakhsh v. MEPCO'), c)[0]).toMatchObject({ kind: 'possible', sameNo: true });
    expect(matchEntries(row('Shoaib Aslam etc v. LDA'), c)[0].kind).toBe('matched');
    expect(matchEntries(row(), c)[0].kind).toBe('matched');
  });

  it('sharing only an office, a public body or a word like "Mills" does not make it the same case', () => {
    const at = (title: string) => [{ srNo: 1, caseNo: 'Writ Petition 10/2026', title }];
    const pairs = [
      ['Ali Raza v. Additional District Judge', 'Zafar Gondal v. Addl. District Judge Multan'],
      ['Zahid Traders v. Commissioner Inland Revenue', 'Rahim Foods v. Commissioner Inland Revenue'],
      ['ABC Textile Mills v. FBR', 'XYZ Textile Mills v. FBR'],
      ['Habib Bank Ltd v. Zahid Butt', 'Allied Bank Ltd v. Rafiq Gill'],
      ['Commissioner Inland Revenue v. Habib Bank', 'Commissioner Inland Revenue v. Allied Bank'],
    ];
    for (const courtId of ['lhc', MALIR])
      for (const [a, b] of pairs) {
        const c = [{ id: 'o', caseNo: 'W.P. 10/2026', title: a, courtId }];
        expect(matchEntries(at(b), c)[0], a).toMatchObject({ kind: 'possible', sameNo: true });
        expect(matchEntries(at(a), c)[0].kind, a).toBe('matched');
      }
  });

  it('the Supreme Court registries have their own numbers too', () => {
    const c = (caseNo: string) => [{ id: 's', caseNo, title: 'Zahid Traders v. Federation', courtId: 'sc' }];
    const row = [{ srNo: 1, caseNo: 'C.P.L.A. 123-L/2026', title: 'Rahim Gill v. Karim Butt' }];
    expect(matchEntries(row, c('C.P. 123/2026'))[0]).toMatchObject({ kind: 'possible', sameNo: true });
    expect(matchEntries([{ ...row[0], title: 'M/s Zahid Traders v. Federation' }], c('C.P. 123-L/2026'))[0].kind).toBe('matched');
  });

  it('splits V/S, a hyphenated Vs and بنام like the conflict check', () => {
    const row = (title: string) => [{ srNo: 2, caseNo: 'PPC 452/2026', title }];
    for (const title of ['The State V/S Kashif Mehmood', 'The State-Vs-Kashif Mehmood', 'The State بنام Kashif Mehmood']) {
      expect(matchEntries(row(title), [mine])[0].kind, title).toBe('matched');
      expect(matchEntries(row('The State v. Kashif Mehmood'), [{ ...mine, title }])[0].kind, title).toBe('matched');
    }
    expect(partyTokens('Zahid Traders V/S Rafiq Gill')).toEqual(['zahid', 'traders']);
  });

  it('text lists follow the same rule', () => {
    const text = '3. PPC 452/2026 The State v. Naveed Jokhio\n22. PPC 452/2026 The State v. Kashif Mehmood';
    expect(matchCauseList(text, [mine])).toEqual([expect.objectContaining({ kind: 'matched', srNo: 22 })]);
    expect(matchCauseList('3. PPC 452/2026 The State v. Naveed Jokhio', [mine])[0]).toMatchObject({ kind: 'possible', sameNo: true });
  });

  it('marks only the chamber’s own rows in the full list', () => {
    expect([...ownRows([sessions, magistrate], [mine])]).toEqual([magistrate]);
    expect(ownRows([sessions], [mine]).size).toBe(0);
  });
});

describe('Sindh High Court numbers', () => {
  const c = (caseNo: string) => [{ id: 's', caseNo, title: 'Ali Raza v. Province of Sindh', courtId: 'shc' }];
  const row = (caseNo: string, title = 'Ali Raza v. Province of Sindh') => [{ srNo: 1, caseNo, title }];

  it('reads the D or S before the number, however it is typed', () => {
    for (const s of ['C.P. No. D-123/2026', 'C.P. D-123/2026', 'CP No.D-123 of 2026', 'C.P-D-123/26', 'Const. P. D - 123/2026'])
      expect(parseCaseNo(s), s).toMatchObject({ number: '123', year: '2026', suffix: 'D', families: expect.arrayContaining(['const']) });
    expect(parseCaseNo('Cr. Bail Appl. No. S-45/2026')).toMatchObject({ family: 'bail', number: '45', suffix: 'S' });
    // a letter that belongs to the kind of case is not a series
    expect(parseCaseNo('C.S-123/2026')).toMatchObject({ family: 'suit', suffix: undefined });
  });

  it('finds a constitutional petition on a list that leaves the letter out', () => {
    expect(matchEntries(row('Const. P. 123/2026'), c('C.P. No. D-123/2026'))[0]).toMatchObject({ kind: 'matched' });
    expect(matchEntries(row('Const. P. 123/2026', 'Rahim Gill v. Karim Butt'), c('C.P. No. D-123/2026'))[0]).toMatchObject({ kind: 'possible', sameNo: true });
    expect(matchCauseList('1. C.P. No. D-123/2026 Ali Raza v. Province of Sindh', c('C.P. D-123/2026'))[0].kind).toBe('matched');
  });

  it('never takes S-123 for D-123', () => {
    expect(matchEntries(row('C.P. No. S-123/2026', 'Rahim Gill v. Karim Butt'), c('C.P. No. D-123/2026'))).toEqual([]);
    expect(matchEntries(row('C.P. No. S-123/2026'), c('C.P. No. D-123/2026'))[0]).toMatchObject({ kind: 'possible' });
  });
});

describe('Lahore lists only the application in a case', () => {
  const row = (caseNo: string, title = 'Shoaib Aslam v. LDA') => ({ srNo: 7, bench: 'Mr. Justice X (Multan)', caseNo, title });
  const NO_YEAR = 'C.M. 1 in Writ Petition 51523 (C.M. filed 2026)';
  const c = (caseNo: string, title = 'Shoaib Aslam v. LDA') => [{ id: 'l', caseNo, title, courtId: 'lhc' }];

  it('the case it names is found when kind, number and a party agree and the case is not newer than the application', () => {
    for (const no of ['W.P. 51523/2023', 'Writ Petition 51523 of 2026']) expect(matchEntries([row(NO_YEAR)], c(no))[0], no).toMatchObject({ kind: 'matched', srNo: 7 });
    const both = [row(NO_YEAR), row('C.M. 2 in Writ Petition 51523 (C.M. filed 2026)')];
    expect(ownRows(both, c('W.P. 51523/2023')).size).toBe(2);
    // its own row, with the year, comes first
    expect(matchEntries([row(NO_YEAR), { ...row('Writ Petition 51523/2023'), srNo: 9 }], c('W.P. 51523/2023'))[0]).toMatchObject({ kind: 'matched', srNo: 9 });
  });

  it('is only possible, and not called another number, when the parties or the kind of case do not settle it', () => {
    for (const [no, title] of [[NO_YEAR, 'Rahim Bakhsh v. MEPCO'], ['C.M. 1 in case 51523 (C.M. filed 2026)'], ['C.M. 2 in case 51523/2023']]) {
      const [hit] = matchEntries([row(no, title)], c('W.P. 51523/2023'));
      expect(hit, no).toMatchObject({ kind: 'possible', application: true });
      expect(hit.sameNo).toBeUndefined();
      expect(ownRows([row(no, title)], c('W.P. 51523/2023')).size).toBe(0);
    }
  });

  it('is another case when the number, the kind or the year cannot be hers', () => {
    const none = (caseNo: string, listed = NO_YEAR) => expect(matchEntries([row(listed, 'Rahim Bakhsh v. MEPCO')], c(caseNo)), caseNo).toEqual([]);
    none('W.P. 51524/2023');
    none('I.C.A. 51523/2023');
    none('W.P. 51523/2023', 'C.M. 1 in Writ Petition 51523 (C.M. filed 2022)');
    none('W.P. 51523/2023', 'C.M. 2 in case 51523/2022');
  });
});

describe('a list the lawyer brings in herself', () => {
  const lhc = { id: 'k', caseNo: 'W.P. 123/2026', title: 'Ali v. State', courtId: 'lhc' };

  it('never takes the number alone when the line names other parties', () => {
    const text = 'CAUSE LIST FOR MONDAY 28-12-2026\n4 W.P. 123/2026 Zaid v. Bakar';
    expect(matchCauseList(text, [lhc], { from: 'unknown' })[0]).toMatchObject({ kind: 'possible', sameNo: true });
    expect(matchCauseList(text, [lhc], { from: 'upload' })[0].kind).toBe('possible');
  });

  it('a bare number counts only when the court is known', () => {
    expect(matchCauseList('4. W.P. 123/2026', [lhc], { from: 'upload' })[0].kind).toBe('matched');
    expect(matchCauseList('4. W.P. 123/2026', [lhc], { from: 'unknown' })[0].kind).toBe('possible');
  });

  it('reads parties printed on the line below the number', () => {
    const c = [{ ...lhc, title: 'Zahid Traders v. Federation' }];
    expect(matchCauseList('4. W.P. 123/2026\nZahid Traders etc', c, { from: 'unknown' })[0].kind).toBe('matched');
    expect(matchCauseList('4. W.P. 123/2026\nBefore: Mr. Justice Zahid Traders', c, { from: 'unknown' })[0].kind).toBe('possible');
  });

  it('reads the day a list is for, and not other dates on it', () => {
    for (const s of ['CAUSE LIST FOR THURSDAY 24-12-2026', 'Thursday, 24-Dec-2026', '24/12/2026', 'DAILY LIST (24-Dec-2026)', 'Cause List for 24th December, 2026', 'Date: 24.12.2026', 'Thursday 24 Dec 26', 'December 24, 2026', '2026-12-24'])
      expect(listDays(s), s).toEqual(['2026-12-24']);
    for (const s of ['Printed on 23-12-2026', '4. W.P. 123/2026 A v. B 24-12-2026', 'FIR dated 01-02-2026', 'Next date: 30-12-2026', 'Weekly list (21.12.2026 TO 24.12.2026)', 'Court No. 21\n15. WP No.30112 of 2026 Zahid Traders v. Federation'])
      expect(listDays(s), s).toEqual([]);
    expect(listDays(['Thursday, 24-Dec-2026\n1. W.P. 1/2026 A v. B', 'Monday, 28-Dec-2026'])).toEqual(['2026-12-24', '2026-12-28']);
  });

  it('never takes the time a browser prints on every page, a week or a wrapped line for the day', () => {
    for (const s of ['22/12/2026, 18:45   Cause List', '12/5/2026, 6:45 PM Daily Cause List', 'CAUSE LIST FOR THE WEEK COMMENCING MONDAY 21-12-2026', 'CAUSE LIST FROM 21-12-2026', 'Cause List for 21 to 24-12-2026', 'dated 12-03-2026 passed by the learned judge'])
      expect(listDays(s), s).toEqual([]);
    for (const s of ['Cause List for Thursday, the 24th of December, 2026', 'CAUSE LIST FOR 24-12-2026 AT 09:00 A.M.', 'LIST OF CASES TO BE HEARD ON THURSDAY 24-12-2026', 'Date : 24-12-2026 Court: Civil Judge'])
      expect(listDays(s), s).toEqual(['2026-12-24']);
    const page = (n: number, body: string) => '22/12/2026, 18:45 Cause List\n' + body + '\nhttps://example.org ' + n + '/2';
    const pages = [page(1, 'CAUSE LIST FOR WEDNESDAY 23-12-2026\n1. W.P. 5/2026 A v. B'), page(2, '9. W.P. 123/2026 Ali Raza v. State')];
    expect(listDays(pages)).toEqual(['2026-12-23']);
    expect(matchCauseList(pages, [{ ...lhc, title: 'Ali Raza v. State' }], { from: 'upload', day: '2026-12-22' })[0]).toMatchObject({ day: '2026-12-23', srNo: 9 });
  });

  it('a date from long ago is not the day of the list', () => {
    const text = 'CAUSE LIST FOR WEDNESDAY 23-12-2026\n1. W.P. 5/2026 A v. B\n12-03-2025\n9. W.P. 123/2026 Ali Raza v. State';
    expect(listDays(text, '2026-10-24')).toEqual(['2026-12-23']);
    expect(matchCauseList(text, [{ ...lhc, title: 'Ali Raza v. State' }], { from: 'upload', day: '2026-12-23', since: '2026-10-24' })[0].day).toBe('2026-12-23');
  });

  it('reads the court room from a heading that also has the date', () => {
    const text = 'COURT NO. 4\n1. W.P. 5/2026 A v. B\nCOURT NO. 5 WEDNESDAY 23-12-2026\n9. W.P. 123/2026 Ali Raza v. State\nLAHORE HIGH COURT 23-12-2026';
    expect(matchCauseList(text, [{ ...lhc, title: 'Ali Raza v. State' }], { from: 'upload' })[0]).toMatchObject({ courtRoom: '5', srNo: 9 });
    expect(matchCauseList('CAUSE LIST LAHORE HIGH COURT 23-12-2026\n9. W.P. 123/2026 Ali Raza v. State', [{ ...lhc, title: 'Ali Raza v. State' }])[0].courtRoom).toBeUndefined();
  });

  it('a name-only match under the day asked for comes before one under another day', () => {
    const text = 'Thursday, 24-Dec-2026\n1. W.P. 7/2026 Zahid Traders v. X\nMonday, 28-Dec-2026\n2. W.P. 8/2026 Zahid Traders v. Y';
    const c = [{ ...lhc, title: 'Zahid Traders v. Federation' }];
    expect(matchCauseList(text, c, { from: 'upload', day: '2026-12-28' })[0]).toMatchObject({ kind: 'possible', day: '2026-12-28', srNo: 2 });
  });

  it('puts each line of a weekly list under its own day', () => {
    const text = 'Thursday, 24-Dec-2026\n1. W.P. 123/2026 Ali Raza v. State\nMonday, 28-Dec-2026\n9. W.P. 123/2026 Ali Raza v. State';
    const c = [{ ...lhc, title: 'Ali Raza v. State' }];
    expect(matchCauseList(text, c, { from: 'upload', day: '2026-12-28' })[0]).toMatchObject({ day: '2026-12-28', srNo: 9 });
    expect(matchCauseList(text, c, { from: 'upload', day: '2026-12-24' })[0]).toMatchObject({ day: '2026-12-24', srNo: 1 });
  });

  it('finds the court named at the top', () => {
    const courts = [
      { id: 'phc', name: 'Peshawar High Court' },
      { id: 'phc-abbottabad', name: 'Peshawar High Court, Abbottabad Bench' },
      { id: 'lhc', name: 'Lahore High Court' },
    ];
    expect(courtOfList('PESHAWAR HIGH COURT, ABBOTTABAD BENCH\nCause list', courts)).toBe('phc-abbottabad');
    expect(courtOfList(['THE LAHORE HIGH COURT, LAHORE'], courts)).toBe('lhc');
    expect(courtOfList('Court No. 21\n1. W.P. 1/2026', courts)).toBeUndefined();
  });
});

describe('saving hits', () => {
  const hit = (caseId: string, more: Partial<CauseListHit> = {}): CauseListHit => ({ caseId, kind: 'matched', page: 1, line: 'x', srNo: 4, courtRoom: '7', bench: 'B', ...more });
  const kase = (id: string) => getDb().cases.find((c) => c.id === id)!;
  let id = '';

  beforeEach(() => {
    window.localStorage.clear();
    loadSamplePractice({ empty: true });
    id = addCase({ title: 'Ali v. State', caseNo: 'W.P. 123/2026', category: 'Civil', courtId: 'ihc', nextHearing: '2026-12-23T09:00:00+05:00' }).id;
  });

  it('never moves the next date back to a day whose hearing is already recorded', () => {
    recordOutcome(id, { date: '2026-12-23', proceedings: 'Adjourned', nextDate: '2027-01-20T09:00:00+05:00', authorId: 'm1' });
    expect(replacedDate(kase(id), '2026-12-23')).toBeUndefined();
    saveCauseListHits('2026-12-23', [hit(id)]);
    expect(pktDateKey(kase(id).nextHearing!)).toBe('2027-01-20');
    expect(getDb().causeList).toEqual([expect.objectContaining({ caseId: id, date: '2026-12-23', courtRoom: '7', srNo: 4 })]);
  });

  it('a closed case given a new date is open again, and one only given its place is not', () => {
    const later = addDays(todayKey(), 20);
    updateDb((db) => void Object.assign(db.cases.find((c) => c.id === id)!, { status: 'disposed', nextHearing: undefined }));
    saveCauseListHits(later, [hit(id)], 'place');
    expect(kase(id)).toMatchObject({ status: 'disposed', nextHearing: undefined });
    saveCauseListHits(later, [hit(id)]);
    expect(kase(id).status).toBe('adjourned');
    expect(pktDateKey(kase(id).nextHearing!)).toBe(later);
  });

  it('says which diary date a save would replace', () => {
    expect(replacedDate(kase(id), '2026-12-24')).toBe('2026-12-23');
    expect(replacedDate(kase(id), '2026-12-23')).toBeUndefined();
  });

  it('can save only the place (automatic) or only the date (a clerk)', () => {
    expect(saveCauseListHits('2026-12-24', [hit(id)], 'place')).toBe(1);
    expect(pktDateKey(kase(id).nextHearing!)).toBe('2026-12-23');
    expect(saveCauseListHits('2026-12-25', [hit(id)], 'date')).toBe(1);
    expect(saveCauseListHits('2026-12-25', [hit(id)], 'date')).toBe(0);
    expect(pktDateKey(kase(id).nextHearing!)).toBe('2026-12-25');
    expect(getDb().causeList.map((e) => e.date)).toEqual(['2026-12-24']);
  });
});

describe('numbers typed in Urdu or Arabic digits', () => {
  it('match the court’s list', () => {
    expect(sameCaseNo(parseCaseNo('W.P. ۱۲۳/۲۰۲۶'), parseCaseNo('W.P. 123/2026'))).toBe(true);
    expect(sameCaseNo(parseCaseNo('W.P. ١٢٣/٢٠٢٦'), parseCaseNo('W.P. 123/2026'))).toBe(true);
    expect(matchCauseList('15. W.P. 123/2026 Ali v. State', [{ id: 'u', caseNo: 'W.P. ۱۲۳/۲۰۲۶', title: 'x' }])[0]).toMatchObject({ kind: 'matched', srNo: 15 });
  });
});
