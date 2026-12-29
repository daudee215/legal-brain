import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSamplePractice, loadSamplePractice } from '../fixtures/samplePractice';
import type { Backend, DocRow, Kind } from '../../src/lib/cloud/sync';
import { startSync, stopSync } from '../../src/lib/cloud/sync';
import { splitDb, type Half } from '../../src/lib/cloud/split';
import { addCase, addDiary, addTask, deleteCase, updateCase, updateTask } from '../../src/lib/mutations';
import { _privateForTest, privateStatus, setPrivateBackend, type PrivateBackend, type PrivateRow, tableMissing } from '../../src/lib/privateData';
import { emptyPrivate, isPrivateItem, overlayPrivate, scheduleDb, sharedHoldsPrivate, splitPrivate } from '../../src/lib/privateSplit';
import { dataChangeProblem } from '../../src/lib/roleGuard';
import { exportBackup, getDb, getSharedDb, privatePart, updateDb } from '../../src/lib/store';
import type { Case, Client, Db, DiaryEntry, DocFile, Task } from '../../src/types';

const ME = 'm1';

/** A practice with one private case (k1) and everything that belongs to it. */
function withPrivateCase(): Db {
  const db = buildSamplePractice();
  db.cases.find((c) => c.id === 'k1')!.private = true;
  db.expenses.push({ id: 'e1', caseId: 'k1', date: '2026-11-01', amount: 500, kind: 'Stamp paper', reimbursed: false });
  db.deadlines.push({ id: 'dl1', caseId: 'k1', remedyId: 'appeal', orderDate: '2026-11-01' });
  db.tasks.push({ id: 'tk1', title: 'Collect copy', caseId: 'k1', assigneeId: ME, done: false, createdAt: '2026-11-01' });
  db.precedents.push({ id: 'px', citation: 'PLD 2020 SC 1', title: 'X v Y', tags: [], note: '', caseIds: ['k1', 'k2'] });
  return db;
}
const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

describe('splitPrivate / overlayPrivate', () => {
  it('a private case goes to the private part with its hearings, fees, expenses, deadlines, cause list, docs, notes and tasks', () => {
    const { shared, priv } = splitPrivate(withPrivateCase(), { meId: ME, booksPrivate: false });
    expect(shared.cases.some((c) => c.id === 'k1')).toBe(false);
    expect(priv.cases.map((c) => c.id)).toEqual(['k1']);
    expect(priv.cases[0].hearings.length).toBe(3); // hearings live inside the case
    for (const k of ['causeList', 'docs', 'diary', 'tasks', 'deadlines', 'fees', 'expenses'] as const) {
      expect((shared[k] as { caseId?: string }[]).some((x) => x.caseId === 'k1'), k).toBe(false);
      expect((priv[k] as { caseId?: string }[]).length, k).toBeGreaterThan(0);
      expect((priv[k] as { caseId?: string }[]).every((x) => x.caseId === 'k1'), k).toBe(true);
    }
    // Nothing of k1 anywhere in what is synced to the chamber.
    expect(JSON.stringify(splitDb(shared))).not.toContain('"k1"');
  });

  it('shared clients and precedents never carry a private case id, and get it back when shown', () => {
    const db = withPrivateCase();
    const { shared, priv } = splitPrivate(db, { meId: ME, booksPrivate: false });
    expect(shared.clients.find((c) => c.id === 'c1')!.caseIds).toEqual(['k9']);
    expect(shared.precedents.find((p) => p.id === 'px')!.caseIds).toEqual(['k2']);
    const shown = overlayPrivate(shared, priv);
    expect(shown.clients.find((c) => c.id === 'c1')!.caseIds.sort()).toEqual(['k1', 'k9']);
    expect(shown.precedents.find((p) => p.id === 'px')!.caseIds.sort()).toEqual(['k1', 'k2']);
    expect(ids(shown.cases)).toEqual(ids(db.cases));
    expect(ids(shown.diary)).toEqual(ids(db.diary));
  });

  it('a note or task marked private on its own is private; a shared case keeps its client shared', () => {
    const db = buildSamplePractice();
    db.diary.push({ id: 'dx', date: '2026-11-01', authorId: ME, text: 'my note', private: true, caseId: 'k2' });
    db.clients.find((c) => c.id === 'c2')!.private = true; // linked to shared case k2
    db.clients.push({ id: 'cx', name: 'Quiet client', phone: '', city: '', cnicMasked: '', caseIds: [], private: true });
    const { shared, priv } = splitPrivate(db, { meId: ME, booksPrivate: false });
    expect(ids(priv.diary)).toEqual(['dx']);
    expect(shared.diary.some((d) => d.id === 'd2')).toBe(true); // other notes on k2 stay shared
    expect(ids(priv.clients)).toEqual(['cx']);
    const c2 = shared.clients.find((c) => c.id === 'c2')!;
    expect(c2.private).toBeUndefined();
  });

  it('Law Books move to the private part only when allowed, with their PDFs', () => {
    const db = buildSamplePractice();
    db.books[0].docId = 'f11';
    db.books.push({ id: 'bx', title: 'Colleague book', author: '', ownerId: 'm2', pages: 1, addedOn: '2026-01-01' });
    expect(splitPrivate(db, { meId: ME, booksPrivate: false }).priv.books).toEqual([]);
    const { shared, priv } = splitPrivate(db, { meId: ME, booksPrivate: true });
    expect(ids(shared.books)).toEqual(['bx']);
    expect(priv.books.length).toBe(4);
    expect(priv.books.every((b) => b.private)).toBe(true);
    expect(priv.docs.map((d) => d.id)).toEqual(['f11']);
    expect(priv.docs[0].private).toBe(true);
  });

  it('when both copies hold a record, the private one wins', () => {
    const db = withPrivateCase();
    const { shared, priv } = splitPrivate(db, { meId: ME, booksPrivate: false });
    const stale: Case = { ...structuredClone(priv.cases[0]), title: 'Brought back by a colleague' };
    delete stale.private;
    const shown = overlayPrivate({ ...shared, cases: [...shared.cases, stale] }, priv);
    expect(shown.cases.filter((c) => c.id === 'k1').map((c) => c.title)).toEqual(['Muhammad Usman v. The State']);
  });

  it('…with the hearing and the payment a colleague added before they knew it had become private', () => {
    const db = withPrivateCase();
    const { shared, priv } = splitPrivate(db, { meId: ME, booksPrivate: false });
    const mine = priv.cases[0];
    const theirs: Case = { ...structuredClone(mine), title: 'Old title', status: 'adjourned', nextHearing: '2099-02-01' };
    delete theirs.private;
    theirs.hearings.push({ date: '2099-01-01', proceedings: 'Recorded by a colleague', nextDate: '2099-02-01' });
    const fee = { ...structuredClone(priv.fees[0] ?? { caseId: 'k1', agreed: 5, payments: [] }) };
    fee.payments = [...fee.payments, { date: '2099-01-01', amount: 777, mode: 'Cash' }];
    const both = { ...shared, cases: [...shared.cases, theirs], fees: [...shared.fees, fee] };
    const shown = overlayPrivate(both, { ...priv, fees: priv.fees.length ? priv.fees : [{ caseId: 'k1', agreed: 5, payments: [] }] });
    const c = shown.cases.find((x) => x.id === 'k1')!;
    expect(c).toMatchObject({ title: mine.title, private: true, status: 'adjourned', nextHearing: '2099-02-01' });
    expect(c.hearings).toHaveLength(mine.hearings.length + 1);
    expect(shown.fees.find((f) => f.caseId === 'k1')!.payments.at(-1)!.amount).toBe(777);
    // Moving it back into the private part takes both out of the chamber's copy, and showing it again adds nothing twice.
    expect(sharedHoldsPrivate({ ...shared, fees: [...shared.fees, fee] }, priv, { meId: ME, booksPrivate: false })).toBe(true);
    const moved = splitPrivate(shown, { meId: ME, booksPrivate: false });
    expect(moved.shared.cases.some((x) => x.id === 'k1')).toBe(false);
    expect(overlayPrivate({ ...moved.shared, cases: [...moved.shared.cases, theirs] }, moved.priv).cases.find((x) => x.id === 'k1')!.hearings).toEqual(c.hearings);
  });
  it('…and an old copy from a colleague does not move the private case back', () => {
    const { shared, priv } = splitPrivate(withPrivateCase(), { meId: ME, booksPrivate: false });
    const stale = { ...structuredClone(priv.cases[0]), nextHearing: '2020-01-01', status: 'adjourned' as const };
    expect(overlayPrivate({ ...shared, cases: [...shared.cases, stale] }, priv).cases.find((c) => c.id === 'k1')).toEqual(priv.cases[0]);
  });

  it('scheduleDb: mine = assigned to me + my private items; chamber = shared items only', () => {
    const db = withPrivateCase();
    db.cases.find((c) => c.id === 'k2')!.private = undefined;
    const mine = scheduleDb(db, 'mine', 'm2');
    expect(mine.cases.every((c) => c.private || c.assignedTo.includes('m2'))).toBe(true);
    expect(mine.cases.some((c) => c.id === 'k2')).toBe(true); // assigned to m2
    const chamber = scheduleDb(db, 'chamber', ME);
    expect(chamber.cases.some((c) => c.id === 'k1')).toBe(false);
    expect(chamber.tasks.some((t) => t.id === 'tk1')).toBe(false);
    expect(chamber.cases.length).toBe(db.cases.length - 1);
  });

  it('isPrivateItem covers items private through their case', () => {
    const db = withPrivateCase();
    expect(isPrivateItem({ caseId: 'k1' }, db)).toBe(true);
    expect(isPrivateItem({ caseId: 'k2' }, db)).toBe(false);
    expect(isPrivateItem({ private: true }, db)).toBe(true);
  });
});

it.each(['zz not a date', '+275760-09-13T00:00:00.000Z', '9999-12-31T23:59:59.999Z'])('a move stamp nobody could have written (%s) does not stop the record from being saved', (stamp) => {
  const db = buildSamplePractice();
  const was = { shared: { ...db, cases: db.cases.map((c, i) => (i ? c : { ...c, sharedAt: stamp })) } as Db, priv: emptyPrivate() };
  const next = { ...was.shared, cases: was.shared.cases.map((c, i) => (i ? c : { ...c, private: true })) };
  const { shared, priv } = splitPrivate(next, { meId: 'm1', booksPrivate: false }, was);
  expect(priv.cases.map((c) => c.id)).toEqual([db.cases[0].id]);
  expect(shared.cases).toHaveLength(db.cases.length - 1);
});

describe('role guard is unaffected by private items', () => {
  it('a junior adding a private case does not change the shared data at all', () => {
    const before = buildSamplePractice();
    const after = structuredClone(before);
    after.cases.push({ ...structuredClone(before.cases[0]), id: 'kp', private: true });
    after.diary.push({ id: 'dp', date: '2026-11-01', authorId: 'm3', text: 'x', caseId: 'kp' });
    const a = splitDb(splitPrivate(before, { meId: 'm3', booksPrivate: false }).shared).data;
    const b = splitDb(splitPrivate(after, { meId: 'm3', booksPrivate: false }).shared).data;
    expect(dataChangeProblem('clerk', a, b, 'm3')).toBeNull();
    expect(b).toEqual(a);
  });
});

// ── In a (fake) cloud chamber ────────────────────────────────────────────────
function fakeChamber(role: 'senior' | 'junior' = 'senior') {
  const seed = buildSamplePractice();
  const halves = splitDb(seed);
  const rows: Record<Kind, DocRow> = { data: { data: structuredClone(halves.data), version: 1 }, billing: { data: structuredClone(halves.billing), version: 1 } };
  const be: Backend = {
    userId: async () => ME,
    loadChamber: async () => ({ id: 'ch1', name: 'Khan & Associates', plan: 'chamber' }),
    loadMembers: async () => seed.chamber.members.map((m) => ({ user_id: m.id, role: m.id === ME ? role : m.role, name: m.name, email: m.email })),
    loadDoc: async (_c, kind) => (kind === 'billing' && role !== 'senior' ? null : structuredClone(rows[kind])),
    saveDoc: async (_c, kind, data, expected) => {
      if (rows[kind].version !== expected) return -1;
      rows[kind] = { data: structuredClone(data), version: expected + 1 };
      return expected + 1;
    },
    listen: () => () => {},
  };
  return { be, rows };
}

function fakePrivate(opts: { missing?: boolean } = {}) {
  const store: { row: PrivateRow | null; missing: boolean; saves: number } = { row: null, missing: !!opts.missing, saves: 0 };
  const be: PrivateBackend = {
    load: async () => (store.missing ? 'missing' : structuredClone(store.row)),
    save: async (_u, _c, row) => {
      if (store.missing) return 'missing';
      store.saves++;
      store.row = structuredClone(row);
    },
  };
  return { be, store };
}

const serverText = (rows: Record<Kind, DocRow>) => JSON.stringify(rows);
const settle = () => vi.advanceTimersByTimeAsync(2000);

describe('private items in a cloud chamber', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    loadSamplePractice();
  });
  afterEach(() => {
    stopSync();
    setPrivateBackend(null);
    vi.useRealTimers();
  });

  it('a private case with hearings, fee, note and task reaches only the private store', async () => {
    const srv = fakeChamber();
    const priv = fakePrivate();
    setPrivateBackend(priv.be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    expect(privateStatus()).toBe('synced');

    const c = addCase({ title: 'Secret v. State', caseNo: 'X-1', category: 'Civil', courtId: 'lhc', clientId: 'c1', private: true });
    updateDb((db) => {
      db.cases.find((x) => x.id === c.id)!.hearings.push({ date: '2026-11-20', proceedings: 'Adjourned' });
      db.fees.push({ caseId: c.id, agreed: 99999, payments: [] });
    });
    addDiary({ text: 'Private strategy', authorId: ME, caseId: c.id });
    addTask({ title: 'Call the client', assigneeId: ME, caseId: c.id });
    addTask({ title: 'My own errand', assigneeId: ME, private: true });
    await settle();

    const server = serverText(srv.rows);
    expect(server).not.toContain(c.id);
    expect(server).not.toContain('Private strategy');
    expect(server).not.toContain('My own errand');
    expect(server).not.toContain('99999');
    const row = JSON.stringify(priv.store.row);
    for (const s of [c.id, 'Private strategy', 'Call the client', 'My own errand', '99999', 'Adjourned']) expect(row).toContain(s);

    // The person still sees one practice, including the client's link to the case.
    expect(getDb().cases.some((x) => x.id === c.id)).toBe(true);
    expect(getDb().clients.find((x) => x.id === 'c1')!.caseIds).toContain(c.id);
    expect(getSharedDb().clients.find((x) => x.id === 'c1')!.caseIds).not.toContain(c.id);
    expect(getDb().fees.find((f) => f.caseId === c.id)?.agreed).toBe(99999);
  });

  it('switching a case to private removes it from the chamber copy, and back again', async () => {
    const srv = fakeChamber();
    setPrivateBackend(fakePrivate().be);
    await startSync('ch1', { backend: srv.be });
    await settle();

    updateCase('k2', { private: true });
    await settle();
    let data = srv.rows.data.data as Half;
    expect((data.cases as Case[]).some((c) => c.id === 'k2')).toBe(false);
    expect((data.diary as DiaryEntry[]).some((d) => d.caseId === 'k2')).toBe(false);
    expect((data.docs as DocFile[]).some((d) => d.caseId === 'k2')).toBe(false);
    expect((data.clients as Client[]).find((c) => c.id === 'c2')!.caseIds).toEqual([]);
    expect(privatePart()!.cases.map((c) => c.id)).toEqual(['k2']);

    updateCase('k2', { private: false });
    await settle();
    data = srv.rows.data.data as Half;
    expect((data.cases as Case[]).find((c) => c.id === 'k2')?.private).toBeUndefined();
    expect((data.diary as DiaryEntry[]).some((d) => d.id === 'd2')).toBe(true);
    expect((data.clients as Client[]).find((c) => c.id === 'c2')!.caseIds).toEqual(['k2']);
    expect(privatePart()!.cases).toEqual([]);
  });

  /** A colleague saves on the server; Postgres gives every object back with its keys in its own order. */
  const colleague = (srv: ReturnType<typeof fakeChamber>, fn: (d: { cases: Case[]; tasks: Task[] }) => void) => {
    const sorted = (x: unknown): unknown =>
      Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => p.length - q.length || (p < q ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x;
    const d = structuredClone(srv.rows.data.data);
    fn(d as never);
    srv.rows.data = { data: sorted(d) as Half, version: srv.rows.data.version + 1 };
  };

  it('a case just made private stays out of the chamber copy when a colleague saves something else in between', async () => {
    const srv = fakeChamber();
    setPrivateBackend(fakePrivate().be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    const c = addCase({ title: 'Meant to be private', caseNo: '', category: 'Civil', courtId: 'lhc' });
    await settle();
    expect(serverText(srv.rows)).toContain('Meant to be private');
    updateCase(c.id, { private: true });
    colleague(srv, (d) => void (d.tasks[0].title = 'Changed by a colleague'));
    await settle();
    expect(serverText(srv.rows)).toContain('Changed by a colleague');
    expect(serverText(srv.rows)).not.toContain('Meant to be private');
    expect(getDb().cases.find((x) => x.id === c.id)?.private).toBe(true);
  });

  it('a hearing a colleague recorded on a case made private meanwhile is kept, in the private copy only', async () => {
    const srv = fakeChamber();
    const priv = fakePrivate();
    setPrivateBackend(priv.be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    updateCase('k2', { private: true });
    colleague(srv, (d) => {
      const k2 = d.cases.find((x) => x.id === 'k2')!;
      k2.hearings.push({ date: '2099-01-01', proceedings: 'Recorded by the clerk', nextDate: '2099-02-01' });
      k2.nextHearing = '2099-02-01';
    });
    await settle();
    await settle();
    expect((srv.rows.data.data.cases as Case[]).some((c) => c.id === 'k2')).toBe(false);
    expect(serverText(srv.rows)).not.toContain('Recorded by the clerk');
    expect(getDb().cases.find((c) => c.id === 'k2')).toMatchObject({ private: true, nextHearing: '2099-02-01' });
    expect(priv.store.row!.data.cases.find((c) => c.id === 'k2')!.hearings.at(-1)!.proceedings).toBe('Recorded by the clerk');
  });

  it('a task of a private case stays private when moved to a shared case or when the case is deleted', async () => {
    const srv = fakeChamber();
    setPrivateBackend(fakePrivate().be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    const c = addCase({ title: 'Secret', caseNo: '', category: 'Civil', courtId: 'lhc', private: true });
    const t = addTask({ title: 'Hidden task', assigneeId: ME, caseId: c.id });
    updateTask(t.id, { caseId: 'k2' });
    expect(getDb().tasks.find((x) => x.id === t.id)!.private).toBe(true);
    const t2 = addTask({ title: 'Second hidden task', assigneeId: ME, caseId: c.id });
    deleteCase(c.id);
    await settle();
    expect(serverText(srv.rows)).not.toContain('Hidden task');
    expect(serverText(srv.rows)).not.toContain('Second hidden task');
    expect(getDb().tasks.find((x) => x.id === t2.id)!.private).toBe(true);
  });

  it('Law Books move out of the chamber copy once the private store answers', async () => {
    const srv = fakeChamber();
    const priv = fakePrivate();
    setPrivateBackend(priv.be);
    expect((srv.rows.data.data.books as unknown[]).length).toBe(4);
    await startSync('ch1', { backend: srv.be });
    await settle();
    expect(srv.rows.data.data.books).toEqual([]);
    expect(priv.store.row!.data.books.length).toBe(4);
    expect(getDb().books.filter((b) => b.ownerId === ME).length).toBe(4);
  });

  it('without the private table on the server: private items stay on this device, books stay put, nothing breaks', async () => {
    const srv = fakeChamber();
    const priv = fakePrivate({ missing: true });
    setPrivateBackend(priv.be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    expect(privateStatus()).toBe('device');
    addTask({ title: 'Device-only errand', assigneeId: ME, private: true });
    await settle();
    expect(serverText(srv.rows)).not.toContain('Device-only errand');
    expect((srv.rows.data.data.books as unknown[]).length).toBe(4);
    expect(window.localStorage.getItem(`lb.priv.v1.${ME}.ch1`)).toContain('Device-only errand');
    expect(getDb().tasks.some((t) => t.title === 'Device-only errand')).toBe(true);

    // The operator runs the SQL: the next change sends everything up.
    priv.store.missing = false;
    addTask({ title: 'After the SQL', assigneeId: ME, private: true });
    await settle();
    await settle();
    expect(JSON.stringify(priv.store.row)).toContain('Device-only errand');
    expect(JSON.stringify(priv.store.row)).toContain('After the SQL');
  });

  it('merges private edits from two devices instead of one overwriting the other', async () => {
    const srv = fakeChamber();
    const priv = fakePrivate();
    setPrivateBackend(priv.be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    addTask({ title: 'From this device', assigneeId: ME, private: true });
    await settle();
    // Another device of the same person saves a newer copy with one more task.
    const other = structuredClone(priv.store.row!);
    other.data.tasks.push({ id: 'other1', title: 'From the phone', assigneeId: ME, done: false, createdAt: '2026-11-29', private: true } as Task);
    other.savedAt = new Date(Date.now() + 1000).toISOString();
    priv.store.row = other;
    addTask({ title: 'Second from this device', assigneeId: ME, private: true });
    await settle();
    const titles = priv.store.row!.data.tasks.map((t) => t.title).sort();
    expect(titles).toEqual(['From the phone', 'From this device', 'Second from this device']);
    expect(getDb().tasks.some((t) => t.id === 'other1')).toBe(true);
  });

  it('a newer copy on the server is shown when the device has no changes of its own', async () => {
    const srv = fakeChamber();
    const priv = fakePrivate();
    priv.store.row = { data: { ...emptyPrivate(), tasks: [{ id: 'srv1', title: 'Saved elsewhere', assigneeId: ME, done: false, createdAt: '2026-11-29', private: true }] }, savedAt: '2026-11-29T10:00:00.000Z' };
    setPrivateBackend(priv.be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    expect(getDb().tasks.some((t) => t.id === 'srv1')).toBe(true);
    expect(serverText(srv.rows)).not.toContain('srv1');
  });

  it('signing out forgets the device copy only once the server has it all', async () => {
    const srv = fakeChamber();
    setPrivateBackend(fakePrivate().be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    addTask({ title: 'Kept safe', assigneeId: ME, private: true });
    await settle();
    expect(window.localStorage.getItem(`lb.priv.v1.${ME}.ch1`)).toBeTruthy();
    stopSync();
    expect(window.localStorage.getItem(`lb.priv.v1.${ME}.ch1`)).toBeNull();
    expect(_privateForTest().session()).toBeNull();
  });

  it('a backup includes the person’s own private items', async () => {
    const srv = fakeChamber();
    setPrivateBackend(fakePrivate().be);
    await startSync('ch1', { backend: srv.be });
    await settle();
    addTask({ title: 'In my backup', assigneeId: ME, private: true });
    expect(exportBackup()).toContain('In my backup');
  });
});

it('tells a server without the private table from a save the server refused', () => {
  expect(tableMissing({ code: 'PGRST205', message: "Could not find the table 'public.user_private_data' in the schema cache" })).toBe(true);
  expect(tableMissing({ code: '42P01', message: 'relation "public.user_private_data" does not exist' })).toBe(true);
  expect(tableMissing({ code: '42501', message: 'new row violates row-level security policy for table "user_private_data"' })).toBe(false);
  expect(tableMissing({ code: '23514', message: 'new row for relation "user_private_data" violates check constraint' })).toBe(false);
});
