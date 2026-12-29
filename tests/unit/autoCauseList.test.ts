import { beforeEach, describe, expect, it } from 'vitest';
import { analyse, download, relevantCourts, wantedFiles, type DayFile, type IndexFile } from '../../src/lib/autoCauseList';
import { matchEntries, saveCauseListHits, type SavedEntry } from '../../src/lib/causeList';
import { addCase, recordOutcome } from '../../src/lib/mutations';
import { getDb } from '../../src/lib/store';
import type { Case } from '../../src/types';
import { loadSamplePractice } from '../fixtures/samplePractice';

const TODAY = '2026-11-23';
const TOMORROW = '2026-11-24';

const mk = (id: string, caseNo: string, title: string, courtId: string, nextHearing?: string, status: Case['status'] = 'pending'): Case => ({
  id,
  chamberId: 'ch',
  caseNo,
  title,
  category: 'Civil',
  courtId,
  judge: '',
  stage: '',
  status,
  filedOn: '2026-01-01',
  nextHearing,
  clientId: '',
  assignedTo: [],
  hearings: [],
});

const ihcTomorrow: DayFile = {
  court: 'ihc',
  date: TOMORROW,
  fetchedAt: '2026-11-23T13:31:00Z',
  entries: [
    { bench: 'Bench A', courtRoom: '3', srNo: 12, caseNo: 'W.P. 5490/2026', title: 'Zahid Traders v. CIR', stage: 'NOTICE CASES' },
    { bench: 'Bench B', courtRoom: '7', srNo: 4, caseNo: 'I.C.A. 88/2026', title: 'Nadia Hussain v. NADRA' },
    { courtRoom: '2', srNo: 9, caseNo: 'W.P. 9999/2026', title: 'Sana Iqbal v. Capital Development Authority' },
  ],
};

describe('analyse', () => {
  const cases = [
    mk('same', 'WP No. 5490 of 2026', 'Zahid Traders v. Federation', 'ihc', '2026-11-24T09:00:00+05:00'),
    mk('other', 'ICA 88/2026', 'Nadia Hussain v. NADRA', 'ihc', '2026-12-03T09:00:00+05:00'),
    mk('weak', 'W.P. 2210/2026', 'Sana Iqbal v. Capital Development Authority', 'ihc', '2026-12-10T09:00:00+05:00'),
    mk('elsewhere', 'W.P. 5490/2026', 'Someone v. Other', 'lhc', '2026-11-24T09:00:00+05:00'),
    mk('closed', 'W.P. 5490/2026', 'Zahid Traders v. Federation', 'ihc', undefined, 'disposed'),
  ];

  it('sorts hits into same-day (to save), other-day and possible; only the case court counts', () => {
    const a = analyse([ihcTomorrow], cases, [], TODAY);
    expect(a.toSave).toEqual([{ date: TOMORROW, hits: [expect.objectContaining({ caseId: 'same', courtRoom: '3', srNo: 12, bench: 'Bench A', kind: 'matched' })] }]);
    expect(a.otherDay).toEqual([expect.objectContaining({ caseId: 'other', date: TOMORROW, diaryDay: '2026-12-03' })]);
    expect(a.possible).toEqual([expect.objectContaining({ caseId: 'weak', date: TOMORROW })]);
    expect([...a.sameDay, ...a.otherDay, ...a.possible].map((f) => f.caseId)).not.toContain('elsewhere');
    expect([...a.sameDay, ...a.otherDay, ...a.possible].map((f) => f.caseId)).not.toContain('closed');
  });

  it('does not ask to save again once the entry is stored, and hides dismissed findings', () => {
    const saved = [{ date: TOMORROW, courtId: 'ihc', bench: 'Bench A', courtRoom: '3', srNo: 12, caseId: 'same' }];
    const a = analyse([ihcTomorrow], cases, saved, TODAY, new Set([`other|${TOMORROW}`, `weak|${TOMORROW}`]));
    expect(a.toSave).toEqual([]);
    expect(a.sameDay).toHaveLength(1);
    expect(a.otherDay).toEqual([]);
    expect(a.possible).toEqual([]);
  });

  it('flags a case with no next date in the diary', () => {
    const a = analyse([ihcTomorrow], [mk('nodate', 'I.C.A. 88/2026', 'Nadia Hussain v. NADRA', 'ihc')], [], TODAY);
    expect(a.otherDay[0]).toMatchObject({ caseId: 'nodate', diaryDay: undefined });
  });

  it('ignores lists for past days and handles text-only lists', () => {
    const old: DayFile = { ...ihcTomorrow, date: '2026-11-20' };
    expect(analyse([old], cases, [], TODAY).sameDay).toEqual([]);
    const text: DayFile = { court: 'phc', date: TOMORROW, fetchedAt: 'x', lines: ['Court No: 4', '15. W.P 14912/2026 Said Rehman v. State'] };
    const a = analyse([text], [mk('p', 'W.P. 14912/2026', 'Said Rehman v. State', 'phc', '2026-11-24T09:00:00+05:00')], [], TODAY);
    expect(a.toSave[0].hits[0]).toMatchObject({ caseId: 'p', courtRoom: '4', srNo: 15 });
  });
});

describe('analyse: what needs a lawyer', () => {
  const at = (date: string) => `${date}T09:00:00+05:00`;
  const day = (date: string, caseNo: string, title: string, more: Partial<DayFile> = {}): DayFile => ({
    court: 'ihc',
    date,
    fetchedAt: '2026-11-23T13:31:00.000Z',
    entries: [{ courtRoom: '3', srNo: 12, bench: 'Bench A', caseNo, title }],
    ...more,
  });
  const NO = 'W.P. 5490/2026';
  const T = 'Zahid Traders v. CIR';
  const heard = (c: Case, date: string): Case => ({ ...c, hearings: [{ date, proceedings: 'Adjourned' }] });

  it('says nothing about a day whose hearing is already recorded, by number or by name', () => {
    const c = heard(mk('h', NO, T, 'ihc', at('2027-01-20')), TODAY);
    expect(analyse([day(TODAY, NO, T)], [c], [], TODAY)).toMatchObject({ otherDay: [], possible: [], sameDay: [] });
    expect(analyse([day(TODAY, 'W.P. 1/2026', T)], [c], [], TODAY).possible).toEqual([]);
    // no next date given: not "no next date in your diary" for the day just heard
    expect(analyse([day(TODAY, NO, T)], [{ ...c, nextHearing: undefined }], [], TODAY).otherDay).toEqual([]);
  });

  it('still reports a real mismatch on a later day after today was recorded', () => {
    const c = heard(mk('h', NO, T, 'ihc', at('2027-01-20')), TODAY);
    expect(analyse([day(TODAY, NO, T), day(TOMORROW, NO, T)], [c], [], TODAY).otherDay.map((f) => f.date)).toEqual([TOMORROW]);
  });

  it('shows the next listing once an earlier one was set aside', () => {
    const c = mk('d', NO, T, 'ihc', at('2027-02-10'));
    const files = [day(TODAY, NO, T), day(TOMORROW, NO, T)];
    expect(analyse(files, [c], [], TODAY).otherDay.map((f) => f.date)).toEqual([TODAY]);
    expect(analyse(files, [c], [], TODAY, new Set([`d|${TODAY}`])).otherDay.map((f) => f.date)).toEqual([TOMORROW]);
    const weak = [day(TODAY, 'W.P. 1/2026', T), day(TOMORROW, 'W.P. 1/2026', T)];
    expect(analyse(weak, [c], [], TODAY, new Set([`d|${TODAY}`])).possible.map((f) => f.date)).toEqual([TOMORROW]);
  });

  it('mentions an earlier listing even when the diary day is listed too, but not a later one', () => {
    const files = [day(TODAY, NO, T), day(TOMORROW, NO, T)];
    const late = analyse(files, [mk('a', NO, T, 'ihc', at(TOMORROW))], [], TODAY);
    expect(late.sameDay.map((f) => f.date)).toEqual([TOMORROW]);
    expect(late.otherDay).toEqual([expect.objectContaining({ date: TODAY, also: true })]);
    expect(analyse(files, [mk('a', NO, T, 'ihc', at(TODAY))], [], TODAY).otherDay).toEqual([]);
  });

  it('asks about a district case whose number belongs to someone else, instead of saving it', () => {
    const malir = 'karachi-malir-district';
    const f: DayFile = { court: malir, date: TOMORROW, fetchedAt: 'x', entries: [{ srNo: 3, bench: 'ASJ-IV', caseNo: 'PPC 452/2026', title: 'The State v. Naveed Jokhio' }] };
    const a = analyse([f], [mk('m', 'PPC 452/2026', 'State v. Kashif Mehmood', malir, at(TOMORROW))], [], TODAY);
    expect(a.toSave).toEqual([]);
    expect(a.possible).toEqual([expect.objectContaining({ caseId: 'm', hit: expect.objectContaining({ sameNo: true }) })]);
  });

  describe('a list issued again', () => {
    const c = mk('r', NO, T, 'ihc', at(TOMORROW));
    const V1 = '2026-11-23T04:00:00.000Z';
    const V2 = '2026-11-23T09:34:00.000Z';
    const entry = (fetchedAt?: string): SavedEntry => ({ date: TOMORROW, courtId: 'ihc', bench: 'Bench A', courtRoom: '3', srNo: 9, caseId: 'r', ...(fetchedAt ? { fetchedAt } : {}) });

    it('an older list never overwrites what a newer one saved', () => {
      expect(analyse([day(TOMORROW, NO, T, { fetchedAt: V1 })], [c], [entry(V2)], TODAY).toSave).toEqual([]);
      expect(analyse([day(TOMORROW, NO, T, { fetchedAt: V2 })], [c], [entry(V1)], TODAY).toSave[0].hits[0]).toMatchObject({ srNo: 12, fetchedAt: V2 });
      // saved before entries remembered their list: treated as older
      expect(analyse([day(TOMORROW, NO, T, { fetchedAt: V1 })], [c], [entry()], TODAY).toSave).toHaveLength(1);
    });

    it('says when the newer list no longer has the case, and keeps the saved entry', () => {
      const gone = day(TOMORROW, 'W.P. 77/2026', 'Someone v. Else', { fetchedAt: V2 });
      expect(analyse([gone], [c], [entry(V1)], TODAY).dropped).toEqual([expect.objectContaining({ caseId: 'r', court: 'ihc', date: TOMORROW, fetchedAt: V2 })]);
      expect(analyse([gone], [c], [entry(V1)], TODAY, new Set([`off|r|${TOMORROW}`])).dropped).toEqual([]);
    });

    it('is quiet for entries that did not come from an older automatic list, and when the number is still there in another form', () => {
      const gone = day(TOMORROW, 'W.P. 77/2026', 'Someone v. Else', { fetchedAt: V2 });
      expect(analyse([gone], [c], [entry()], TODAY).dropped).toEqual([]); // an upload
      expect(analyse([gone], [c], [entry(V2)], TODAY).dropped).toEqual([]);
      expect(analyse([gone], [heard(c, TOMORROW)], [entry(V1)], TODAY).dropped).toEqual([]);
      expect(analyse([day(TOMORROW, 'CM/1/5490/26', 'Someone v. Else', { fetchedAt: V2 })], [c], [entry(V1)], TODAY).dropped).toEqual([]);
    });

    it('a stranger’s case with the same number does not hide that hers was taken off', () => {
      const dropped = (caseNo: string) => analyse([day(TOMORROW, caseNo, 'Rahim Gill v. Karim Butt', { fetchedAt: V2 })], [c], [entry(V1)], TODAY).dropped;
      for (const no of ['W.P. 5490/2019', 'I.C.A. 5490/2026']) expect(dropped(no), no).toHaveLength(1);
      expect(dropped('W.P. 5490')).toEqual([]); // no year to go by: perhaps hers after all
    });

    it('does not say a case left the list when part of the list could not be read', () => {
      const gone = day(TOMORROW, 'W.P. 77/2026', 'Someone v. Else', { fetchedAt: V2, missing: ['Multan'] });
      expect(analyse([gone], [c], [entry(V1)], TODAY).dropped).toEqual([]);
    });

    it('a row kept from an earlier fetch counts as that old', () => {
      const f = day(TOMORROW, NO, T, { fetchedAt: '2026-11-23T13:00:00.000Z', missing: ['Multan'] });
      f.entries![0].fetchedAt = V1;
      expect(analyse([f], [c], [entry(V2)], TODAY).toSave).toEqual([]);
    });

    it('asks again when a confirmed possible match moved to another serial', () => {
      const named = day(TOMORROW, 'W.P. 1/2026', T, { fetchedAt: V2 });
      expect(analyse([named], [c], [entry(V1)], TODAY).possible).toHaveLength(1);
      expect(analyse([named], [c], [{ ...entry(V2), srNo: 12 }], TODAY).possible).toEqual([]);
      expect(analyse([named], [c], [entry()], TODAY).possible).toEqual([]);
    });
  });
});

describe('matchEntries', () => {
  it('prefers number matches and keeps court room / serial from the entry', () => {
    const hits = matchEntries(ihcTomorrow.entries!, [{ id: 'a', caseNo: 'Writ Petition 5490-2026', title: 'X v. Y' }]);
    expect(hits).toEqual([expect.objectContaining({ caseId: 'a', kind: 'matched', courtRoom: '3', srNo: 12, line: 'W.P. 5490/2026 Zahid Traders v. CIR' })]);
  });
});

describe('download', () => {
  const index: IndexFile = {
    generatedAt: 'x',
    files: [
      { court: 'ihc', date: TOMORROW, count: 3, fetchedAt: ihcTomorrow.fetchedAt, path: 'ihc/2026-11-24.json' },
      { court: 'ihc', date: '2026-11-20', count: 3, fetchedAt: 'x', path: 'ihc/2026-11-20.json' },
      { court: 'phc', date: TOMORROW, count: 1, fetchedAt: 'x', path: 'phc/2026-11-24.json' },
      { court: 'ihc', date: TOMORROW, count: 1, fetchedAt: 'x', path: '../../evil.json' },
    ],
  };

  it('asks only for future days of the chamber courts, same origin', async () => {
    expect(wantedFiles(index, ['ihc'], TODAY).map((f) => f.path)).toEqual(['ihc/2026-11-24.json']);
    const asked: string[] = [];
    const fake = (async (url: string) => {
      asked.push(url);
      if (url === '/cause-lists/index.json') return new Response(JSON.stringify(index));
      if (url === '/cause-lists/ihc/2026-11-24.json') return new Response(JSON.stringify(ihcTomorrow));
      return new Response('', { status: 404 });
    }) as unknown as typeof fetch;
    const d = await download(['ihc'], TODAY, fake);
    expect(asked).toEqual(['/cause-lists/index.json', '/cause-lists/ihc/2026-11-24.json']);
    expect(d.files).toHaveLength(1);
  });

  it('reports a day file that could not be downloaded, instead of leaving it out silently', async () => {
    const only = (file: () => Response) =>
      (async (url: string) => (url === '/cause-lists/index.json' ? new Response(JSON.stringify(index)) : file())) as unknown as typeof fetch;
    const phc = { court: 'phc', date: TOMORROW };
    const lost = await download(['phc'], TODAY, only(() => new Response('', { status: 404 })));
    expect(lost).toMatchObject({ indexFailed: false, files: [], failed: [phc] });
    const wrong = await download(['phc'], TODAY, only(() => new Response(JSON.stringify({ ...ihcTomorrow }))));
    expect(wrong).toMatchObject({ files: [], failed: [phc] });
    const fine = await download(['phc'], TODAY, only(() => new Response(JSON.stringify({ ...ihcTomorrow, ...phc }))));
    expect(fine).toMatchObject({ indexFailed: false, failed: [] });
    expect(fine.files).toHaveLength(1);
  });

  it('keeps the last good copy when a later check fails, and says so', async () => {
    const at = (fetchedAt: string): IndexFile => ({ generatedAt: 'x', files: [{ court: 'sc', date: TOMORROW, count: 3, fetchedAt, path: 'sc/2026-11-24.json' }] });
    const v1: DayFile = { ...ihcTomorrow, court: 'sc', fetchedAt: 'v1' };
    const good = await download(['sc'], TODAY, (async (u: string) => new Response(JSON.stringify(u.endsWith('index.json') ? at('v1') : v1))) as unknown as typeof fetch);
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    const off = await download(['sc'], TODAY, offline, good);
    expect(off).toMatchObject({ indexFailed: true, checkedAt: good.checkedAt, files: [v1] });
    const half = await download(['sc'], TODAY, (async (u: string) => (u.endsWith('index.json') ? new Response(JSON.stringify(at('v2'))) : new Response('', { status: 500 }))) as unknown as typeof fetch, good);
    expect(half).toMatchObject({ indexFailed: false, files: [v1], failed: [{ court: 'sc', fetchedAt: 'v2' }] });
  });

  it('treats a missing index (not deployed yet / offline) as nothing to do, and says the check failed', async () => {
    const d = await download(['ihc'], TODAY, (async () => new Response('', { status: 404 })) as unknown as typeof fetch);
    expect(d).toMatchObject({ index: null, files: [], indexFailed: true });
    const off = await download(['ihc'], TODAY, (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch);
    expect(off.files).toEqual([]);
  });
});

describe('index → match → save (practice data on this device)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    loadSamplePractice({ empty: true });
  });

  it('saves same-day hits without moving the date, and "Update next date" moves a mismatched case', () => {
    const same = addCase({ title: 'Zahid Traders v. Federation', caseNo: 'W.P. 5490/2026', category: 'Tax', courtId: 'ihc', nextHearing: '2026-11-24T10:30:00+05:00' });
    const other = addCase({ title: 'Nadia Hussain v. NADRA', caseNo: 'I.C.A. 88/2026', category: 'Service', courtId: 'ihc', nextHearing: '2026-12-03T09:00:00+05:00' });
    expect(relevantCourts(getDb().cases)).toEqual(['ihc']);

    let a = analyse([ihcTomorrow], getDb().cases, getDb().causeList, TODAY);
    for (const g of a.toSave) saveCauseListHits(g.date, g.hits);
    let db = getDb();
    expect(db.causeList).toEqual([{ date: TOMORROW, courtId: 'ihc', bench: 'Bench A', courtRoom: '3', srNo: 12, caseId: same.id, fetchedAt: ihcTomorrow.fetchedAt }]);
    expect(db.cases.find((c) => c.id === same.id)?.nextHearing).toBe('2026-11-24T10:30:00+05:00'); // time kept

    a = analyse([ihcTomorrow], db.cases, db.causeList, TODAY);
    expect(a.toSave).toEqual([]);
    expect(a.otherDay.map((f) => f.caseId)).toEqual([other.id]);

    // One tap: "Update next date"
    saveCauseListHits(a.otherDay[0].date, [a.otherDay[0].hit]);
    db = getDb();
    expect(db.cases.find((c) => c.id === other.id)?.nextHearing).toBe('2026-11-24T09:00:00+05:00');
    expect(db.causeList.find((e) => e.caseId === other.id)).toMatchObject({ courtRoom: '7', srNo: 4 });
    expect(analyse([ihcTomorrow], db.cases, db.causeList, TODAY).otherDay).toEqual([]);
  });

  it('raises no alarm after the day’s outcome is recorded with a next date', () => {
    const c = addCase({ title: 'Zahid Traders v. Federation', caseNo: 'W.P. 5490/2026', category: 'Tax', courtId: 'ihc', nextHearing: '2026-11-24T09:00:00+05:00' });
    for (const g of analyse([ihcTomorrow], getDb().cases, getDb().causeList, TOMORROW).toSave) saveCauseListHits(g.date, g.hits, 'place');
    recordOutcome(c.id, { date: TOMORROW, proceedings: 'Adjourned', nextDate: '2027-01-20T09:00:00+05:00', authorId: 'm1' });
    expect(analyse([ihcTomorrow], getDb().cases, getDb().causeList, TOMORROW)).toMatchObject({ otherDay: [], possible: [], dropped: [], toSave: [] });
  });
});
