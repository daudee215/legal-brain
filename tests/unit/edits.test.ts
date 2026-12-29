import { beforeEach, describe, expect, it } from 'vitest';
import { pktDateKey, pktHhmm } from '../../src/lib/dates';
import { updateDeadline } from '../../src/lib/deadlines';
import {
  addCase,
  addClient,
  addDiary,
  addExpense,
  addPayment,
  addTask,
  deleteClient,
  deleteDiary,
  deleteExpense,
  deleteHearing,
  deletePayment,
  recordOutcome,
  updateBook,
  updateCase,
  updateClient,
  updateDiary,
  updateDocument,
  updateExpense,
  updateHearing,
  updatePayment,
  updateTask,
  upsertFee,
} from '../../src/lib/mutations';
import { getDb, updateDb } from '../../src/lib/store';
import { dataChangeProblem } from '../../src/lib/roleGuard';
import { loadSamplePractice } from '../fixtures/samplePractice';

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
});

const kase = () => addCase({ title: 'X v. Y', caseNo: 'S. 1/2026', category: 'Civil', courtId: 'lhc', nextHearing: '2026-11-23T09:00:00+05:00' });
const caseOf = (id: string) => getDb().cases.find((c) => c.id === id)!;

describe('updateCase', () => {
  it('changes the details and trims text', () => {
    const c = kase();
    updateCase(c.id, { title: '  A v. B  ', judge: ' Single Bench-IX ', stage: 'Arguments', caseNo: ' W.P. 9/2026 ', filedOn: '2026-01-05' });
    expect(caseOf(c.id)).toMatchObject({ title: 'A v. B', judge: 'Single Bench-IX', stage: 'Arguments', caseNo: 'W.P. 9/2026', filedOn: '2026-01-05' });
  });

  it('rejects an empty title, an unknown court and no members — and changes nothing', () => {
    const c = kase();
    expect(() => updateCase(c.id, { title: '  ' })).toThrow('Case title is required');
    expect(() => updateCase(c.id, { courtId: 'nope' })).toThrow('Pick the court');
    expect(() => updateCase(c.id, { assignedTo: [] })).toThrow();
    expect(() => updateCase('missing', { title: 'Z' })).toThrow('Case not found');
    expect(caseOf(c.id).title).toBe('X v. Y');
  });

  it('moves the case between clients and clears the next hearing', () => {
    const a = addClient({ name: 'Ali' });
    const b = addClient({ name: 'Bano' });
    const c = addCase({ title: 'Ali v. State', caseNo: '', category: 'Criminal', courtId: 'lhc', clientId: a.id, nextHearing: '2026-12-01T09:00:00+05:00' });
    updateCase(c.id, { clientId: b.id, nextHearing: undefined });
    const db = getDb();
    expect(db.clients.find((x) => x.id === a.id)?.caseIds).toEqual([]);
    expect(db.clients.find((x) => x.id === b.id)?.caseIds).toEqual([c.id]);
    expect(caseOf(c.id).nextHearing).toBeUndefined();
    expect('nextHearing' in caseOf(c.id)).toBe(false);
  });

  it('still takes a plain status change (Kanban)', () => {
    const c = kase();
    updateCase(c.id, { status: 'reserved' });
    expect(caseOf(c.id).status).toBe('reserved');
  });
});

describe('clients', () => {
  it('updateClient validates the name and saves the rest', () => {
    const cl = addClient({ name: 'Ali Raza', phone: '0300-1' });
    updateClient(cl.id, { phone: ' 0321-7654321 ', city: 'Multan', cnicMasked: '36302-*****-5' });
    expect(getDb().clients[0]).toMatchObject({ name: 'Ali Raza', phone: '0321-7654321', city: 'Multan', cnicMasked: '36302-*****-5' });
    expect(() => updateClient(cl.id, { name: ' ' })).toThrow('Client name is required');
    expect(() => updateClient('nope', { city: 'x' })).toThrow('Client not found');
  });

  it('deleteClient keeps the cases, unlinked', () => {
    const cl = addClient({ name: 'Ali' });
    const c = addCase({ title: 'Ali v. State', caseNo: '', category: 'Criminal', courtId: 'lhc', clientId: cl.id });
    deleteClient(cl.id);
    expect(getDb().clients).toHaveLength(0);
    expect(caseOf(c.id).clientId).toBe('');
  });
});

describe('hearings', () => {
  it('updateHearing corrects the entry and moves the case next date with it', () => {
    const c = kase();
    recordOutcome(c.id, { date: '2026-11-23T09:00:00+05:00', proceedings: 'Adjourned.', nextDate: '2026-12-12T09:00:00+05:00', authorId: 'm1' });
    updateHearing(c.id, 0, { date: '2026-11-22T09:00:00+05:00', proceedings: ' Arguments heard. ', nextDate: '2026-12-15T09:00:00+05:00' });
    const after = caseOf(c.id);
    expect(after.hearings[0]).toMatchObject({ date: '2026-11-22T09:00:00+05:00', proceedings: 'Arguments heard.', nextDate: '2026-12-15T09:00:00+05:00' });
    expect(after.nextHearing).toBe('2026-12-15T09:00:00+05:00');
    expect(after.status).toBe('adjourned');
  });

  it('leaves the case next date alone when it was set elsewhere', () => {
    const c = kase();
    recordOutcome(c.id, { date: '2026-11-23T09:00:00+05:00', proceedings: 'Adjourned.', nextDate: '2026-12-12T09:00:00+05:00', authorId: 'm1' });
    updateCase(c.id, { nextHearing: '2026-12-20T09:00:00+05:00' });
    updateHearing(c.id, 0, { nextDate: '2026-12-13T09:00:00+05:00' });
    expect(caseOf(c.id).nextHearing).toBe('2026-12-20T09:00:00+05:00');
  });

  it('validates proceedings, dates and the index', () => {
    const c = kase();
    recordOutcome(c.id, { date: '2026-11-23', proceedings: 'Adjourned.', authorId: 'm1' });
    expect(() => updateHearing(c.id, 0, { proceedings: '  ' })).toThrow();
    expect(() => updateHearing(c.id, 0, { nextDate: '2026-11-01' })).toThrow('Next date is before the hearing date');
    expect(() => updateHearing(c.id, 4, { proceedings: 'x' })).toThrow('Hearing not found');
    expect(caseOf(c.id).hearings[0].proceedings).toBe('Adjourned.');
  });

  it('deleteHearing removes only that entry', () => {
    const c = kase();
    recordOutcome(c.id, { date: '2026-11-20', proceedings: 'One.', authorId: 'm1' });
    recordOutcome(c.id, { date: '2026-11-21', proceedings: 'Two.', authorId: 'm1' });
    deleteHearing(c.id, 0);
    expect(caseOf(c.id).hearings.map((h) => h.proceedings)).toEqual(['Two.']);
    expect(() => deleteHearing(c.id, 3)).toThrow();
  });

  it('finds the hearing by its id when a merge moved it while its form was open', () => {
    const c = kase();
    recordOutcome(c.id, { date: '2026-11-20', proceedings: 'One.', authorId: 'm1' });
    recordOutcome(c.id, { date: '2026-11-21', proceedings: 'Two.', authorId: 'm1' });
    const [one, two] = caseOf(c.id).hearings;
    expect(one.id && two.id && one.id !== two.id).toBe(true);
    updateDb((db) => void db.cases.find((x) => x.id === c.id)!.hearings.unshift({ date: '2026-11-19', proceedings: 'From another device.' }));
    updateHearing(c.id, 0, { proceedings: 'One, corrected.' }, one.id);
    expect(caseOf(c.id).hearings.map((h) => h.proceedings)).toEqual(['From another device.', 'One, corrected.', 'Two.']);
    expect(caseOf(c.id).hearings[1].id).toBe(one.id);
    deleteHearing(c.id, 1, two.id);
    expect(caseOf(c.id).hearings.map((h) => h.proceedings)).toEqual(['From another device.', 'One, corrected.']);
    // Deleted meanwhile: nothing else goes in its place.
    expect(() => deleteHearing(c.id, 1, two.id)).toThrow('Hearing not found');
    expect(() => updateHearing(c.id, 1, { proceedings: 'x' }, two.id)).toThrow('Hearing not found');
    expect(caseOf(c.id).hearings).toHaveLength(2);
  });
});

describe('tasks', () => {
  it('updateTask changes wording, assignee, case and due; blank clears', () => {
    const c = kase();
    const t = addTask({ title: 'Apply copy', assigneeId: 'm1', due: '2026-11-30' });
    updateTask(t.id, { title: ' Collect certified copy ', assigneeId: 'm3', caseId: c.id, due: '2026-12-02' });
    expect(getDb().tasks[0]).toMatchObject({ title: 'Collect certified copy', assigneeId: 'm3', caseId: c.id, due: '2026-12-02' });
    updateTask(t.id, { caseId: '', due: '' });
    expect(getDb().tasks[0].caseId).toBeUndefined();
    expect(getDb().tasks[0].due).toBeUndefined();
  });

  it('rejects an empty title or an unknown member', () => {
    const t = addTask({ title: 'Apply copy', assigneeId: 'm1' });
    expect(() => updateTask(t.id, { title: '' })).toThrow('Task is empty');
    expect(() => updateTask(t.id, { assigneeId: 'ghost' })).toThrow();
  });
});

describe('diary', () => {
  it('updateDiary and deleteDiary', () => {
    const c = kase();
    const e = addDiary({ text: 'Bar meeting', authorId: 'm1' });
    updateDiary(e.id, { text: ' Bar meeting at 4 ', caseId: c.id });
    expect(getDb().diary.find((x) => x.id === e.id)).toMatchObject({ text: 'Bar meeting at 4', caseId: c.id });
    updateDiary(e.id, { caseId: '' });
    expect(getDb().diary.find((x) => x.id === e.id)?.caseId).toBeUndefined();
    expect(() => updateDiary(e.id, { text: ' ' })).toThrow('Note is empty');
    updateDiary(e.id, { date: '2026-11-03' });
    const moved = getDb().diary.find((x) => x.id === e.id)!.date;
    expect([pktDateKey(moved), pktHhmm(moved)]).toEqual(['2026-11-03', pktHhmm(e.date)]);
    expect(() => updateDiary(e.id, { date: '0026-11-03' })).toThrow('Note date is not a valid date');
    expect(() => updateDiary(e.id, { date: '' })).toThrow('Note date is not a valid date');
    expect(getDb().diary.find((x) => x.id === e.id)!.date).toBe(moved);
    deleteDiary(e.id);
    expect(getDb().diary.some((x) => x.id === e.id)).toBe(false);
  });
});

describe('fees', () => {
  it('upsertFee edits the agreed fee', () => {
    const c = kase();
    upsertFee(c.id, 100000);
    upsertFee(c.id, 120000);
    expect(getDb().fees.find((f) => f.caseId === c.id)?.agreed).toBe(120000);
  });

  it('updatePayment and deletePayment', () => {
    const c = kase();
    addPayment(c.id, { date: '2026-11-01', amount: 30000, mode: 'Cash', note: 'Retainer' });
    addPayment(c.id, { date: '2026-11-10', amount: 5000, mode: 'Online' });
    updatePayment(c.id, 0, { date: '2026-11-02', amount: 35000, mode: 'Cheque', note: '  ' });
    const ledger = () => getDb().fees.find((f) => f.caseId === c.id)!;
    expect(ledger().payments[0]).toEqual({ id: expect.any(String), no: 1, date: '2026-11-02', amount: 35000, mode: 'Cheque' });
    expect(() => updatePayment(c.id, 0, { date: '2026-11-02', amount: 0, mode: 'Cash' })).toThrow();
    expect(() => updatePayment(c.id, 9, { date: '2026-11-02', amount: 10, mode: 'Cash' })).toThrow('Payment not found');
    deletePayment(c.id, 1);
    expect(ledger().payments).toHaveLength(1);
  });

  it('a corrected payment can keep a promise', () => {
    const c = kase();
    addPayment(c.id, { date: '2026-11-05', amount: 1000, mode: 'Cash' });
    updateDb((db) => {
      db.fees.find((f) => f.caseId === c.id)!.promises = [{ id: 'p1', amount: 20000, dueOn: '2026-11-30', madeOn: '2026-11-01' }];
    });
    updatePayment(c.id, 0, { date: '2026-11-05', amount: 20000, mode: 'Cash' });
    expect(getDb().fees.find((f) => f.caseId === c.id)?.promises?.[0].keptOn).toBe('2026-11-05');
  });

  it('a kept promise is open again when its payment is made smaller or deleted', () => {
    const c = kase();
    const promise = () => getDb().fees.find((f) => f.caseId === c.id)!.promises![0].keptOn;
    const pay = () => addPayment(c.id, { date: '2026-11-05', amount: 20000, mode: 'Cash' });
    updateDb((db) => void db.fees.push({ caseId: c.id, agreed: 0, payments: [], promises: [{ id: 'p1', amount: 20000, dueOn: '2026-11-30', madeOn: '2026-11-01' }] }));
    pay();
    expect(promise()).toBe('2026-11-05');
    updatePayment(c.id, 0, { date: '2026-11-05', amount: 15000, mode: 'Cash' });
    expect(promise()).toBeUndefined();
    deletePayment(c.id, 0);
    pay();
    expect(promise()).toBe('2026-11-05');
    deletePayment(c.id, 0);
    expect(promise()).toBeUndefined();
  });

  describe('receipt numbers', () => {
    const pay = (id: string, amount: number) => addPayment(id, { date: '2026-11-05', amount, mode: 'Cash' });
    const numbers = (id: string) => getDb().fees.find((f) => f.caseId === id)!.payments.map((p) => [p.amount, p.no]);

    it('are given once: a deleted one is not used again, and a corrected payment keeps its own', () => {
      const c = kase();
      for (const n of [100, 200, 300]) pay(c.id, n);
      deletePayment(c.id, 0);
      pay(c.id, 400);
      expect(numbers(c.id)).toEqual([[200, 2], [300, 3], [400, 4]]);
      updatePayment(c.id, 1, { date: '2026-11-06', amount: 350, mode: 'Online' });
      expect(numbers(c.id)).toEqual([[200, 2], [350, 3], [400, 4]]);
      deletePayment(c.id, 2);
      pay(c.id, 500);
      expect(numbers(c.id)).toEqual([[200, 2], [350, 3], [500, 5]]);
    });

    it('payments from before they were stored keep the number of their place in the list', () => {
      const c = kase();
      const old = (amount: number) => ({ date: '2026-11-01', amount, mode: 'Cash' as const });
      updateDb((db) => void db.fees.push({ caseId: c.id, agreed: 0, payments: [old(100), old(200), old(300)] }));
      pay(c.id, 400);
      expect(numbers(c.id)).toEqual([[100, undefined], [200, undefined], [300, undefined], [400, 4]]);
      updatePayment(c.id, 1, old(250));
      deletePayment(c.id, 0);
      expect(numbers(c.id)).toEqual([[250, 2], [300, 3], [400, 4]]);
      deletePayment(c.id, 2);
      pay(c.id, 500);
      expect(numbers(c.id)).toEqual([[250, 2], [300, 3], [500, 5]]);
    });

    it('a payment is found by its id when a merge moved it while its form was open', () => {
      const c = kase();
      pay(c.id, 100);
      pay(c.id, 200);
      const [a, b] = getDb().fees.find((f) => f.caseId === c.id)!.payments;
      updateDb((db) => void db.fees.find((f) => f.caseId === c.id)!.payments.reverse());
      updatePayment(c.id, 0, { date: '2026-11-05', amount: 150, mode: 'Cash' }, a.id);
      expect(numbers(c.id)).toEqual([[200, 2], [150, 1]]);
      deletePayment(c.id, 1, b.id);
      expect(numbers(c.id)).toEqual([[150, 1]]);
      expect(() => deletePayment(c.id, 0, b.id)).toThrow('Payment not found');
      expect(() => updatePayment(c.id, 0, { date: '2026-11-05', amount: 1, mode: 'Cash' }, b.id)).toThrow('Payment not found');
    });
  });

  it('updateExpense and deleteExpense', () => {
    const c = kase();
    const e = addExpense({ caseId: c.id, date: '2026-11-02', amount: 500, kind: 'Photocopies', note: 'x' });
    updateExpense(e.id, { amount: 750, kind: 'Stamp paper', note: '' });
    expect(getDb().expenses[0]).toMatchObject({ amount: 750, kind: 'Stamp paper' });
    expect(getDb().expenses[0].note).toBeUndefined();
    expect(() => updateExpense(e.id, { amount: -1 })).toThrow();
    deleteExpense(e.id);
    expect(getDb().expenses).toHaveLength(0);
  });
});

describe('documents and books', () => {
  const doc = { id: 'd1', name: 'Plaint.pdf', folder: 'Pleadings', sizeKb: 10, uploadedOn: '2026-11-01', uploadedBy: 'm1', blobKey: 'blob-1', storagePath: 'ch1/d1-Plaint.pdf' };

  it('updateDocument changes only the metadata, keeping the stored file where it is', () => {
    const c = kase();
    updateDb((db) => void db.docs.push({ ...doc }));
    updateDocument('d1', { name: 'Amended plaint', folder: 'Orders', caseId: c.id });
    const d = getDb().docs[0];
    expect(d).toMatchObject({ name: 'Amended plaint.pdf', folder: 'Orders', caseId: c.id, blobKey: 'blob-1', storagePath: 'ch1/d1-Plaint.pdf' });
    updateDocument('d1', { caseId: '' });
    expect(getDb().docs[0].caseId).toBeUndefined();
    expect(() => updateDocument('d1', { name: '  ' })).toThrow('File name is required');
    expect(() => updateDocument('d1', { caseId: 'nope' })).toThrow('Case not found');
  });

  it('updateBook', () => {
    updateDb((db) => void db.books.push({ id: 'b1', title: 'PLD', author: '', ownerId: 'm1', pages: 10, addedOn: '2026-11-01' }));
    updateBook('b1', { title: ' PLD 2026 ', author: 'PLD Publishers', pages: 412 });
    expect(getDb().books[0]).toMatchObject({ title: 'PLD 2026', author: 'PLD Publishers', pages: 412 });
    expect(() => updateBook('b1', { title: '' })).toThrow();
    expect(() => updateBook('b1', { pages: 1.5 })).toThrow();
  });
});

describe('deadlines', () => {
  it('updateDeadline changes remedy, order date and note', () => {
    const c = kase();
    updateDb((db) => void db.deadlines.push({ id: 'dl', caseId: c.id, remedyId: 'crim-appeal-hc', orderDate: '2026-11-01' }));
    updateDeadline('dl', { orderDate: '2026-11-03', note: 'against conviction' });
    expect(getDb().deadlines[0]).toMatchObject({ orderDate: '2026-11-03', note: 'against conviction' });
    expect(() => updateDeadline('dl', { remedyId: 'nope' })).toThrow('Pick a remedy');
  });
});

describe('role guard on corrections', () => {
  const kc = (hearings: unknown[]) => ({ id: 'A', title: 'A', stage: 'x', status: 'pending', hearings });
  it('a clerk may add a hearing but not correct an old one', () => {
    const saved = { cases: [kc([{ date: '2026-11-01', proceedings: 'One' }])] };
    const added = { cases: [kc([{ date: '2026-11-01', proceedings: 'One' }, { date: '2026-11-02', proceedings: 'Two' }])] };
    const fixed = { cases: [kc([{ date: '2026-11-01', proceedings: 'Corrected' }])] };
    expect(dataChangeProblem('clerk', saved, added)).toBeNull();
    expect(dataChangeProblem('clerk', saved, fixed)).toBe('cases');
    expect(dataChangeProblem('junior', saved, fixed)).toBeNull();
  });
  it('a clerk may edit tasks and diary notes but not clients', () => {
    expect(dataChangeProblem('clerk', { tasks: [{ id: 't', title: 'a' }] }, { tasks: [{ id: 't', title: 'b' }] })).toBeNull();
    expect(dataChangeProblem('clerk', { diary: [{ id: 'd', text: 'a' }] }, { diary: [{ id: 'd', text: 'b' }] })).toBeNull();
    expect(dataChangeProblem('clerk', { clients: [{ id: 'c', phone: '1' }] }, { clients: [{ id: 'c', phone: '2' }] })).toBe('clients');
  });
});
