import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDate, formatDayDate, formatPk, formatPkIn, formatTime, formatTimeIn, isRealDate, pktDateKey, pktHhmm, setScreenDateLang, skipSunday, addDays, weekday, weekdayIn } from '../../src/lib/dates';
import {
  addCase,
  addExpense,
  addPayment,
  addTask,
  deleteCase,
  deleteHearing,
  recordOutcome,
  sameFileNo,
  updateCase,
  updateDocument,
  updateHearing,
  updateTask,
} from '../../src/lib/mutations';
import { recordedOn, setNextHearing } from '../../src/lib/nextHearing';
import { dataChangeProblem } from '../../src/lib/roleGuard';
import { getDb, updateDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

/** Saturday 26 December 2026, 11:00 in Pakistan. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T06:00:00Z') });
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
});
afterEach(() => {
  setScreenDateLang('en');
  vi.useRealTimers();
});

const at = (day: string, time = '09:00') => `${day}T${time}:00+05:00`;
const kase = (over: Partial<Parameters<typeof addCase>[0]> = {}) =>
  addCase({ title: 'X v. Y', caseNo: 'S. 1/2026', category: 'Civil', courtId: 'lhc', nextHearing: at('2026-12-26'), ...over });
const caseOf = (id: string) => getDb().cases.find((c) => c.id === id)!;
/** Put something in the data that the app would now refuse, as an older version could have saved it. */
const force = (id: string, patch: object) => updateDb((db) => void Object.assign(db.cases.find((c) => c.id === id)!, patch));

describe('one check for every date that is saved', () => {
  it('knows a real day with a sensible four-digit year', () => {
    for (const ok of ['2026-12-26', at('2027-01-05'), '2026-12-31T20:30:00Z', '1998-02-28']) expect(isRealDate(ok), ok).toBe(true);
    for (const bad of ['', '20277-01-05', at('20277-01-05'), '0027-01-05', '2027-02-31', at('2027-02-31'), '2027-13-01', '2126-01-01', '2027-01-05x', 'soon', undefined]) expect(isRealDate(bad), String(bad)).toBe(false);
  });

  it('refuses a mistyped date wherever one can be saved, and changes nothing', () => {
    const c = kase();
    const before = JSON.stringify(getDb());
    const bad = at('20277-01-05');
    expect(() => kase({ nextHearing: bad })).toThrow('Next hearing is not a valid date');
    expect(() => kase({ filedOn: '2026-02-31' })).toThrow('Filing date is not a valid date');
    expect(() => updateCase(c.id, { nextHearing: at('2027-02-31') })).toThrow('Next hearing is not a valid date');
    expect(() => recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: bad, authorId: 'm1' })).toThrow('Next date is not a valid date');
    expect(() => recordOutcome(c.id, { date: bad, proceedings: 'Adjourned', authorId: 'm1' })).toThrow('Hearing date is not a valid date');
    expect(() => addPayment(c.id, { date: '', amount: 25000, mode: 'Cash' })).toThrow('Payment date is required');
    expect(() => addExpense({ caseId: c.id, date: '', amount: 500, kind: 'Travel' })).toThrow('Date is required');
    expect(() => addTask({ title: 'Copy', assigneeId: 'm1', due: '20277-01-05' })).toThrow('Due date is not a valid date');
    expect(setNextHearing(c.id, '20277-01-05')).toBe(false);
    expect(JSON.stringify(getDb())).toBe(before);
  });

  it('an outcome cannot be for a day still to come, nor adjourned to a day before the hearing', () => {
    const c = kase();
    expect(() => recordOutcome(c.id, { date: at('2026-12-27'), proceedings: 'Adjourned', nextDate: at('2027-01-09'), authorId: 'm1' })).toThrow('This hearing has not happened yet');
    expect(() => recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2026-01-10'), authorId: 'm1' })).toThrow('Next date is before the hearing date');
    expect(caseOf(c.id).hearings).toEqual([]);
  });
});

describe('a bad date already saved', () => {
  it('is read as "no date" instead of stopping the page', () => {
    for (const bad of ['', '20277-01-05', at('20277-01-05'), '2026-13-45', 'soon']) {
      expect(pktDateKey(bad), bad).toBe('');
      expect(formatPk(bad), bad).toBe('—');
      expect(formatPkIn(bad, 'ur'), bad).toBe('—');
      expect(formatTime(bad), bad).toBe('—');
      expect(formatTimeIn(bad, 'ur'), bad).toBe('—');
      expect(pktHhmm(bad, '09:00'), bad).toBe('09:00');
    }
    expect(addDays('', 7)).toBe('');
    expect(weekday('')).toBe('');
    expect(weekdayIn('', 'ur')).toBe('');
    setScreenDateLang('ur');
    expect(formatDate('')).toBe('—');
  });

  it('can be put right', () => {
    const c = kase();
    force(c.id, { nextHearing: at('20277-01-05') });
    updateCase(c.id, { nextHearing: at('2027-01-05') });
    expect(caseOf(c.id).nextHearing).toBe(at('2027-01-05'));
  });
});

describe('Sundays', () => {
  it('a shortcut date on a Sunday moves to Monday, and the day is shown with the date', () => {
    expect(addDays('2026-12-18', 30)).toBe('2027-01-17');
    expect(skipSunday('2027-01-17')).toBe('2027-01-18');
    expect(skipSunday('2027-01-18')).toBe('2027-01-18');
    expect(formatDayDate('2027-01-18')).toBe('Mon, 18 Jan 2027');
    expect(formatDayDate('0202-01-18')).toBe('—'); // a year still being typed
    setScreenDateLang('ur');
    expect(formatDayDate('2027-01-18')).toContain('پیر، 18 جنوری 2027');
  });
});

describe('correcting a hearing moves the case with it', () => {
  it('even when only the time was changed since, keeping that time', () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-20'), authorId: 'm1' });
    updateCase(c.id, { nextHearing: at('2027-01-20', '10:30') });
    updateHearing(c.id, 0, { nextDate: at('2027-01-12') });
    expect(caseOf(c.id).nextHearing).toBe(at('2027-01-12', '10:30'));
  });

  it('leaves the time alone when only the wording is corrected, and clears the date when it is removed', () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-20'), authorId: 'm1' });
    updateCase(c.id, { nextHearing: at('2027-01-20', '10:30') });
    updateHearing(c.id, 0, { proceedings: 'Adjourned at request', nextDate: at('2027-01-20') });
    expect(caseOf(c.id).nextHearing).toBe(at('2027-01-20', '10:30'));
    updateHearing(c.id, 0, { nextDate: '' });
    expect(caseOf(c.id).nextHearing).toBeUndefined();
  });

  it('a next date added to a reserved hearing becomes the case’s next hearing', () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Reserved', status: 'reserved', authorId: 'm1' });
    updateHearing(c.id, 0, { nextDate: at('2027-01-05') });
    expect(caseOf(c.id)).toMatchObject({ status: 'adjourned', nextHearing: at('2027-01-05') });
  });

  it('reopens a case that was marked decided by mistake, without the mistaken result', () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Decided', status: 'decided', result: 'Suit decreed', authorId: 'm1' });
    updateHearing(c.id, 0, { proceedings: 'Adjourned', nextDate: at('2027-01-05') });
    expect(caseOf(c.id)).toMatchObject({ status: 'adjourned', nextHearing: at('2027-01-05') });
    expect(caseOf(c.id).result).toBeUndefined();
  });

  it('a hearing cannot be moved to a day still to come', () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Reserved', status: 'reserved', authorId: 'm1' });
    expect(() => updateHearing(c.id, 0, { date: at('2027-12-26') })).toThrow('This hearing has not happened yet');
  });

  it('old history never puts a date on the case', () => {
    const c = kase({ nextHearing: undefined });
    recordOutcome(c.id, { date: at('2026-11-20'), proceedings: 'Reserved', status: 'reserved', authorId: 'm1' });
    recordOutcome(c.id, { date: at('2026-12-20'), proceedings: 'Reserved', status: 'reserved', authorId: 'm1' });
    updateHearing(c.id, 0, { nextDate: at('2027-01-05') }); // not the latest hearing
    updateHearing(c.id, 1, { nextDate: at('2026-12-24') }); // already past
    expect(caseOf(c.id)).toMatchObject({ status: 'reserved' });
    expect(caseOf(c.id).nextHearing).toBeUndefined();
  });
});

describe('deleting a hearing recorded on the wrong case', () => {
  it('puts back the date, status, stage and result it replaced', () => {
    const c = kase({ nextHearing: at('2026-12-28', '10:30'), stage: 'Evidence' });
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Decided', status: 'decided', stage: 'Judgment', result: 'Decreed', authorId: 'm1' });
    deleteHearing(c.id, 0);
    expect(caseOf(c.id)).toMatchObject({ status: 'pending', stage: 'Evidence', nextHearing: at('2026-12-28', '10:30'), hearings: [] });
    expect(caseOf(c.id).result).toBeUndefined();
  });

  it('also after the hearing was corrected first', () => {
    const c = kase({ nextHearing: at('2026-12-28') });
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-25'), authorId: 'm1' });
    updateHearing(c.id, 0, { nextDate: at('2027-01-26') });
    deleteHearing(c.id, 0);
    expect(caseOf(c.id)).toMatchObject({ status: 'pending', nextHearing: at('2026-12-28') });
  });

  it('goes back to a next date that was corrected after the mistaken hearing was added', () => {
    const c = kase({ nextHearing: at('2026-12-26') });
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-09'), authorId: 'm1' });
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Meant for another case', nextDate: at('2027-01-25'), authorId: 'm1' });
    updateHearing(c.id, 0, { nextDate: at('2027-01-12') });
    expect(caseOf(c.id).nextHearing).toBe(at('2027-01-25'));
    deleteHearing(c.id, 1);
    expect(caseOf(c.id).nextHearing).toBe(at('2027-01-12'));
    deleteHearing(c.id, 0);
    expect(caseOf(c.id)).toMatchObject({ status: 'pending', nextHearing: at('2026-12-26') });
  });

  it('keeps what was changed on the case since', () => {
    const c = kase({ nextHearing: at('2026-12-28') });
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-25'), authorId: 'm1' });
    updateCase(c.id, { stage: 'Final arguments' });
    updateHearing(c.id, 0, { nextDate: at('2027-01-26') });
    updateCase(c.id, { nextHearing: at('2027-02-01') });
    deleteHearing(c.id, 0);
    expect(caseOf(c.id)).toMatchObject({ nextHearing: at('2027-02-01'), stage: 'Final arguments' });
  });

  it('two mistaken outcomes deleted one after the other, in any order, bring back the real date', () => {
    for (const order of [[0, 0], [1, 0]]) {
      const c = kase({ nextHearing: at('2026-12-28') });
      recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-25'), authorId: 'm1' });
      recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-29'), authorId: 'm1' });
      for (const i of order) deleteHearing(c.id, i);
      expect(caseOf(c.id), order.join()).toMatchObject({ status: 'pending', nextHearing: at('2026-12-28'), hearings: [] });
    }
  });

  it('a hearing saved before this was remembered leaves the case as it is', () => {
    const c = kase({ nextHearing: at('2027-01-25') });
    force(c.id, { hearings: [{ date: at('2026-12-20'), proceedings: 'Adjourned', nextDate: at('2027-01-25') }] });
    deleteHearing(c.id, 0);
    expect(caseOf(c.id).nextHearing).toBe(at('2027-01-25'));
  });

  it('a clerk may still record an outcome', () => {
    const c = kase();
    const saved = { cases: getDb().cases };
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-09'), authorId: 'm3' });
    expect(dataChangeProblem('clerk', saved, { cases: getDb().cases })).toBeNull();
  });
});

describe('a closed case given a new hearing', () => {
  const decided = () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Decided', status: 'decided', result: 'Decreed', authorId: 'm1' });
    return c;
  };

  it('is open again, from Edit case or from a scanned order', () => {
    const a = decided();
    expect(updateCase(a.id, { nextHearing: at('2027-01-05') }).status).toBe('adjourned');
    const b = decided();
    setNextHearing(b.id, '2027-01-05');
    expect(caseOf(b.id).status).toBe('adjourned');
  });

  it('stays closed for a past date, an unchanged day, or when a status is chosen', () => {
    const c = decided();
    updateCase(c.id, { nextHearing: at('2026-12-01') });
    expect(caseOf(c.id).status).toBe('decided');
    force(c.id, { nextHearing: at('2027-01-05') });
    updateCase(c.id, { title: 'New title', nextHearing: at('2027-01-05', '10:30') });
    expect(caseOf(c.id).status).toBe('decided');
    updateCase(c.id, { status: 'disposed', nextHearing: at('2027-01-06') });
    expect(caseOf(c.id).status).toBe('disposed');
  });
});

describe('a case closed by hand', () => {
  it('stops waiting for its next hearing, but keeps a date already past', () => {
    for (const day of ['2026-12-26', '2026-12-28', '20277-01-05']) {
      const c = kase();
      force(c.id, { nextHearing: at(day) });
      updateCase(c.id, { status: 'disposed' });
      expect(caseOf(c.id).status).toBe('disposed');
      expect('nextHearing' in caseOf(c.id), day).toBe(false);
    }
    const old = kase({ nextHearing: at('2026-12-01') });
    updateCase(old.id, { status: 'decided' });
    expect(caseOf(old.id).nextHearing).toBe(at('2026-12-01'));
  });

  it('an edit that does not close it leaves the date alone', () => {
    const c = kase({ nextHearing: at('2026-12-28') });
    updateCase(c.id, { status: 'reserved' });
    expect(caseOf(c.id).nextHearing).toBe(at('2026-12-28'));
    updateCase(c.id, { status: 'decided' });
    force(c.id, { nextHearing: at('2026-12-28') });
    updateCase(c.id, { status: 'disposed', title: 'New title' });
    expect(caseOf(c.id).nextHearing).toBe(at('2026-12-28'));
  });

  it('has a result that can be corrected or removed', () => {
    const c = kase();
    updateCase(c.id, { status: 'decided', result: ' Decreed ' });
    expect(caseOf(c.id).result).toBe('Decreed');
    updateCase(c.id, { result: ' ' });
    expect('result' in caseOf(c.id)).toBe(false);
  });

  it('opened again and later disposed of, does not show the earlier result', () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-20'), proceedings: 'Decided', status: 'decided', result: 'Decreed', authorId: 'm1' });
    updateCase(c.id, { status: 'pending' });
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Disposed', status: 'disposed', authorId: 'm1' });
    expect(caseOf(c.id).result).toBeUndefined();
    deleteHearing(c.id, 1);
    expect(caseOf(c.id)).toMatchObject({ status: 'pending', result: 'Decreed' });
  });
});

describe('filing date', () => {
  it('uses Pakistan’s day and says when it was not given', () => {
    vi.setSystemTime(new Date('2026-12-26T21:00:00Z')); // 2 am on the 27th in Pakistan
    const c = kase();
    expect(caseOf(c.id)).toMatchObject({ filedOn: '2026-12-27', filedOnUnknown: true });
    updateCase(c.id, { filedOn: '2015-03-01' });
    expect(caseOf(c.id).filedOn).toBe('2015-03-01');
    expect(caseOf(c.id).filedOnUnknown).toBeUndefined();
  });

  it('a filing date given when adding is kept, and numbers the file in its year', () => {
    const c = kase({ filedOn: '2015-03-01' });
    expect(caseOf(c.id)).toMatchObject({ filedOn: '2015-03-01', fileNo: '2015/001' });
    expect(caseOf(c.id).filedOnUnknown).toBeUndefined();
  });
});

describe('chamber file number', () => {
  it('finds a number used twice, offers the next free one, and refuses one in use', () => {
    const a = kase();
    const b = kase({ title: 'P v. Q' });
    force(b.id, { fileNo: caseOf(a.id).fileNo });
    expect(sameFileNo(b.id, '2026/001')).toEqual({ title: 'X v. Y', free: '2026/002' });
    expect(() => updateCase(b.id, { fileNo: ' 2026/001 ' })).not.toThrow(); // unchanged
    updateCase(b.id, { fileNo: ' 2026/002 ' });
    expect(caseOf(b.id).fileNo).toBe('2026/002');
    expect(sameFileNo(b.id, '2026/002')).toBeNull();
    expect(() => updateCase(b.id, { fileNo: '2026/001' })).toThrow('That file number is already used by X v. Y');
  });
});

describe('payments against a promise', () => {
  const promised = () => {
    const c = kase();
    updateDb((db) => void db.fees.push({ caseId: c.id, agreed: 70000, payments: [], promises: [{ id: 'p1', amount: 50000, dueOn: '2027-01-05', madeOn: '2026-12-10' }, { id: 'p2', amount: 20000, dueOn: '2027-01-20', madeOn: '2026-12-10' }] }));
    return c;
  };
  const kept = (id: string) => getDb().fees.find((f) => f.caseId === id)!.promises!.map((p) => p.keptOn);

  it('"Mark received" closes the promise that was pressed', () => {
    const c = promised();
    addPayment(c.id, { date: '2026-12-26', amount: 20000, mode: 'Cash' }, 'p2');
    expect(kept(c.id)).toEqual([undefined, '2026-12-26']);
  });

  it('a smaller amount than promised does not', () => {
    const c = promised();
    addPayment(c.id, { date: '2026-12-26', amount: 15000, mode: 'Cash' }, 'p2');
    expect(kept(c.id)).toEqual([undefined, undefined]);
  });
});

describe('what a deleted case leaves behind', () => {
  const doc = { id: 'd1', name: 'Plaint.pdf', folder: 'Pleadings', sizeKb: 10, uploadedOn: '2026-11-01', uploadedBy: 'm1' };

  it('files, notes and tasks stay, no longer linked; money and precedent links go', () => {
    const c = kase();
    const t = addTask({ title: 'Copy', assigneeId: 'm1', caseId: c.id });
    addExpense({ caseId: c.id, date: '2026-12-01', amount: 500, kind: 'Travel' });
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-09'), authorId: 'm1' });
    updateDb((db) => {
      db.docs.push({ ...doc, caseId: c.id });
      db.precedents.push({ id: 'pr1', citation: '2020 SCMR 1', title: 'A v. B', tags: [], note: '', caseIds: [c.id, 'other'] });
    });
    deleteCase(c.id);
    const db = getDb();
    expect(db.expenses).toEqual([]);
    expect(db.precedents[0].caseIds).toEqual(['other']);
    expect(db.tasks.find((x) => x.id === t.id)).toMatchObject({ title: 'Copy' });
    for (const x of [...db.tasks, ...db.docs, ...db.diary]) expect(x.caseId).toBeUndefined();
    expect(JSON.stringify(db)).not.toContain(c.id);
  });

  it('a file or task still pointing at a deleted case can be edited', () => {
    const t = addTask({ title: 'Copy', assigneeId: 'm1' });
    updateDb((db) => {
      db.docs.push({ ...doc, caseId: 'gone' });
      db.tasks.find((x) => x.id === t.id)!.caseId = 'gone';
    });
    updateDocument('d1', { name: 'Order.pdf', caseId: 'gone' });
    updateTask(t.id, { title: 'Certified copy', caseId: 'gone' });
    expect(getDb().docs[0].name).toBe('Order.pdf');
    expect(getDb().tasks[0].title).toBe('Certified copy');
    expect(() => updateDocument('d1', { caseId: 'nope' })).toThrow('Case not found');
  });

  it('a file kept private by accident can be shared again, on purpose only', () => {
    const secret = kase({ private: true });
    const shared = kase();
    updateDb((db) => void db.docs.push({ ...doc, caseId: secret.id }));
    updateDocument('d1', { caseId: shared.id });
    expect(getDb().docs[0].private).toBe(true);
    updateDocument('d1', { private: false });
    expect(getDb().docs[0].private).toBeUndefined();
    updateDocument('d1', { private: true });
    expect(getDb().docs[0].private).toBe(true);
  });
});

describe('already recorded today', () => {
  it('is true once the case has moved on from the day, not for a hearing wrongly dated ahead', () => {
    const c = kase();
    expect(recordedOn(caseOf(c.id), '2026-12-26')).toBe(false);
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-09'), authorId: 'm1' });
    expect(recordedOn(caseOf(c.id), '2026-12-26')).toBe(true);
    // An older Munshi Mode could save a hearing on the next date itself, before that day came.
    force(c.id, { hearings: [{ date: at('2027-01-09'), proceedings: 'Adjourned', nextDate: at('2027-01-09') }] });
    expect(recordedOn(caseOf(c.id), '2027-01-09')).toBe(false);
  });
});
