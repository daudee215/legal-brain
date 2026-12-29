/** Two people, or one person on two devices, working on the same case before either of them has synced. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Half } from '../../src/lib/cloud/split';
import { dismissCaseNotes, getSyncStatus, resetPatchSupport, startSync, stopSync, type Backend, type Kind } from '../../src/lib/cloud/sync';
import { addDiary, addPayment, addTask, addWork, deleteDiary, deleteHearing, deleteTask, recordOutcome, updateHearing } from '../../src/lib/mutations';
import { setReminded } from '../../src/lib/reminders';
import { getDb, updateDb } from '../../src/lib/store';
import type { Case, FeeLedger, Hearing, Role } from '../../src/types';

const OLD: Hearing = { date: '2026-12-01', proceedings: 'Notice isued', nextDate: '2026-12-26' };
const kase = (id: string, extra: Partial<Case> = {}): Case => ({
  id, chamberId: 'c1', caseNo: '', title: `Case ${id}`, category: 'Civil', courtId: 'lhc', judge: '', stage: 'Evidence', status: 'pending',
  filedOn: '2026-01-01', nextHearing: '2026-12-26', clientId: '', assignedTo: ['u1'], hearings: [structuredClone(OLD)], ...extra,
});

/** Postgres keeps an object's keys by length, then alphabetically: never in the order the app wrote them. */
function jsonb<T>(x: T): T {
  if (Array.isArray(x)) return x.map(jsonb) as T;
  if (!x || typeof x !== 'object') return x;
  const e = Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1));
  return Object.fromEntries(e.map(([k, v]) => [k, jsonb(v)])) as T;
}

/** What `cases_outcome_only` allows someone who may not edit cases: 'live' is the server of today, 'stage1' the one after supabase/stage1-2026-12.sql. */
function outcomeOnly(rule: 'live' | 'stage1', o: Case[], n: Case[]) {
  const skip = ['hearings', 'stage', 'status', 'nextHearing', 'result', ...(rule === 'stage1' ? ['remindedFor'] : [])];
  const text = (x: unknown) => JSON.stringify(jsonb(x));
  const rest = (c: Case) => text(Object.fromEntries(Object.entries(c).filter(([k]) => !skip.includes(k))));
  return o.length === n.length && o.every((a, i) => {
    const b = n[i];
    const grown = b.hearings.length > a.hearings.length;
    return rest(a) === rest(b) && text(b.hearings.slice(0, a.hearings.length)) === text(a.hearings)
      && (rule === 'live' || grown || (['stage', 'status', 'result', 'nextHearing'] as const).every((k) => a[k] === b[k] || (k === 'nextHearing' && /^\d{4}-/.test(b[k] ?? ''))));
  });
}

function server(role: Role, opts: { rule?: 'live' | 'stage1'; cases?: Case[]; fees?: FeeLedger[] } = {}) {
  const rows: Record<Kind, { data: Half; version: number }> = {
    data: { data: { cases: opts.cases ?? [kase('A')] }, version: 1 },
    billing: { data: { fees: opts.fees ?? [] }, version: 1 },
  };
  const net = { offline: false, loseReply: false };
  const guard = () => {
    if (net.offline) throw new TypeError('Failed to fetch');
  };
  const be: Backend = {
    userId: async () => 'u1',
    loadChamber: async () => (guard(), { id: 'c1', name: 'Khan & Associates' }),
    loadMembers: async () => (guard(), [{ user_id: 'u1', role, name: 'Ayesha', email: 'a@example.com' }]),
    loadDoc: async (_c, kind) => (guard(), kind === 'billing' && role !== 'senior' ? null : jsonb(structuredClone(rows[kind]))),
    saveDoc: async (_c, kind, data, expected) => {
      guard();
      if (rows[kind].version !== expected) return -1;
      if (role === 'clerk' && !outcomeOnly(opts.rule ?? 'live', (rows.data.data.cases ?? []) as Case[], data.cases as Case[]))
        throw Object.assign(new Error('forbidden: your role may not change "cases"'), { code: '42501' });
      rows[kind] = { data: structuredClone(data), version: expected + 1 };
      if (net.loseReply) {
        net.loseReply = false;
        throw new TypeError('Failed to fetch');
      }
      return expected + 1;
    },
    listen: () => () => {},
  };
  return {
    be, rows, net,
    /** A colleague (or this person's other device) saves on the server. */
    other(kind: Kind, fn: (d: Record<string, never[]>) => void) {
      const d = structuredClone(rows[kind].data);
      fn(d as never);
      rows[kind] = { data: d, version: rows[kind].version + 1 };
    },
    case: (id: string) => (rows.data.data.cases as Case[]).find((c) => c.id === id),
    fees: () => (rows.billing.data.fees as FeeLedger[])[0],
  };
}
type Srv = ReturnType<typeof server>;

const find = (d: Record<string, never[]>, id: string) => (d.cases as Case[]).find((c) => c.id === id)!;
const said = (c: Case | undefined) => c?.hearings.map((h) => h.proceedings);
const here = (id: string) => getDb().cases.find((c) => c.id === id);
/** What a colleague's phone does to the case when they record a hearing. */
const outcome = (c: Case, h: Hearing) => {
  c.hearings.push(h);
  c.nextHearing = h.nextDate;
  c.status = 'adjourned';
};
const record = (id: string, nextDate?: string, text = `Heard ${id}`, date = '2026-12-26') => recordOutcome(id, { date, proceedings: text, nextDate, authorId: 'u1' });

const debounce = () => vi.advanceTimersByTimeAsync(800);
async function offline(srv: Srv, work: () => void) {
  srv.net.offline = true;
  work();
  await debounce();
}
async function reconnect(srv: Srv) {
  srv.net.offline = false;
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(2000);
  expect(getSyncStatus().status).toBe('saved');
}
/** Close the app and open it again; what the browser stored stays. */
async function reopen(srv: Srv) {
  const all = { ...window.localStorage };
  stopSync();
  window.localStorage.clear();
  for (const [k, v] of Object.entries(all)) window.localStorage.setItem(k, v);
  await startSync('c1', { backend: srv.be, userId: 'u1' });
  await vi.advanceTimersByTimeAsync(2000);
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T10:00:00+05:00') });
  window.localStorage.clear();
  resetPatchSupport();
});
afterEach(() => {
  stopSync();
  vi.useRealTimers();
});

describe('the same case or fee ledger changed on two devices', () => {
  it('both payments, promises, hearings and work entries are kept', async () => {
    const first = { date: '2026-12-01', amount: 10000, mode: 'Cash' as const };
    const srv = server('senior', { fees: [{ caseId: 'A', agreed: 100000, payments: [first] }] });
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    await offline(srv, () => {
      addPayment('A', { date: '2026-12-26', amount: 25000, mode: 'Cash' });
      updateDb((db) => void (db.fees[0].promises = [{ id: 'mine', amount: 1, dueOn: '2027-01-01', madeOn: '2026-12-26' }]));
      addWork('A', { date: '2026-12-26', minutes: 120, note: 'Two hours' });
      updateHearing('A', 0, { proceedings: 'Notice issued' }); // a spelling mistake, corrected
    });
    srv.other('billing', (d) => {
      const f = d.fees[0] as FeeLedger;
      f.payments.push({ date: '2026-12-26', amount: 40000, mode: 'Bank transfer' });
      f.promises = [{ id: 'theirs', amount: 2, dueOn: '2027-01-02', madeOn: '2026-12-26' }];
    });
    srv.other('data', (d) => {
      outcome(find(d, 'A'), { date: '2026-12-26', proceedings: 'Evidence recorded', nextDate: '2027-01-08' });
      find(d, 'A').work = [{ id: 'w', date: '2026-12-26', minutes: 180, note: 'Three hours', by: 'u2' }];
    });
    await reconnect(srv);

    expect(srv.fees().payments.map((p) => p.amount)).toEqual([10000, 40000, 25000]);
    expect(srv.fees().promises!.map((p) => p.id).sort()).toEqual(['mine', 'theirs']);
    expect(said(srv.case('A'))).toEqual(['Notice issued', 'Evidence recorded']);
    expect(srv.case('A')!.work!.map((w) => w.note).sort()).toEqual(['Three hours', 'Two hours']);
    expect(srv.case('A')!.nextHearing).toBe('2027-01-08');
    expect(getDb().fees[0].payments).toHaveLength(3);
  });

  it('two first payments on a case with no ledger yet are both kept, with the agreed fee', async () => {
    const srv = server('senior');
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    await offline(srv, () => addPayment('A', { date: '2026-12-26', amount: 20000, mode: 'Cash' }));
    srv.other('billing', (d) => void (d.fees as FeeLedger[]).push({ caseId: 'A', agreed: 100000, payments: [{ date: '2026-12-26', amount: 50000, mode: 'Cheque' }] }));
    await reconnect(srv);
    expect(srv.fees()).toMatchObject({ agreed: 100000, payments: [{ amount: 50000 }, { amount: 20000 }] });
  });

  it('a payment whose save arrived but whose answer was lost is not entered twice', async () => {
    const srv = server('senior');
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    srv.net.loseReply = true;
    addPayment('A', { date: '2026-12-26', amount: 20000, mode: 'Cash' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(srv.fees().payments).toHaveLength(1);
    expect(getDb().fees[0].payments).toHaveLength(1);
    expect(getSyncStatus().status).toBe('saved');
  });

  it('a hearing whose answer was lost and that was then corrected, or deleted, stays one hearing, or none', async () => {
    for (const change of ['correct', 'delete'] as const) {
      window.localStorage.clear();
      const srv = server('senior');
      await startSync('c1', { backend: srv.be, userId: 'u1' });
      srv.net.loseReply = true;
      record('A', '2027-01-20');
      await debounce();
      expect(said(srv.case('A'))).toHaveLength(2);
      await offline(srv, () => (change === 'correct' ? updateHearing('A', 1, { proceedings: 'Heard, part', nextDate: '2027-01-25' }) : deleteHearing('A', 1)));
      await reconnect(srv);
      expect(said(srv.case('A')), change).toEqual(change === 'correct' ? ['Notice isued', 'Heard, part'] : ['Notice isued']);
      expect(srv.case('A')!.nextHearing?.slice(0, 10), change).toBe(change === 'correct' ? '2027-01-25' : '2026-12-26');
      expect(getSyncStatus().cases, change).toEqual([]);
      stopSync();
    }
  });

  it('a junior’s late phone does not replace the hearing the senior recorded', async () => {
    const srv = server('junior');
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    await offline(srv, () => record('A', '2027-01-15', 'By the junior'));
    srv.other('data', (d) => outcome(find(d, 'A'), { date: '2026-12-26', proceedings: 'By the senior', nextDate: '2027-01-05' }));
    await reconnect(srv);
    expect(said(srv.case('A'))).toEqual(['Notice isued', 'By the senior', 'By the junior']);
    // Nobody can tell which date is right, so the earlier one is kept (it cannot be missed) and the person is asked to check.
    expect(srv.case('A')!.nextHearing).toBe('2027-01-05');
    expect(here('A')!.nextHearing).toBe('2027-01-05');
    expect(getSyncStatus().cases).toEqual([{ id: 'A', title: 'Case A', why: 'dates', kept: '2027-01-05', other: '2027-01-15' }]);
    dismissCaseNotes('dates');
    expect(getSyncStatus().cases).toEqual([]);
  });

  it('the date from the newer hearing holds, whoever syncs last', async () => {
    const srv = server('junior');
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    await offline(srv, () => record('A', '2026-12-27', 'Adjourned for a day'));
    srv.other('data', (d) => {
      outcome(find(d, 'A'), { date: '2026-12-26', proceedings: 'Adjourned', nextDate: '2026-12-27' });
      outcome(find(d, 'A'), { date: '2026-12-27', proceedings: 'Arguments', nextDate: '2027-02-02' });
    });
    await reconnect(srv);
    expect(srv.case('A')!.nextHearing).toBe('2027-02-02');
    expect(getSyncStatus().cases).toEqual([]);
  });
});

describe('a clerk’s day at court without signal', () => {
  const day = () => ['A', 'B', 'C', 'D'].forEach((id) => record(id, '2027-01-20'));
  const four = () => server('clerk', { cases: ['A', 'B', 'C', 'D'].map((id) => kase(id)) });

  it('every outcome is saved when the senior recorded, corrected or added a hearing on one of the cases', async () => {
    const changes: [string, (c: Case) => void][] = [
      ['recorded', (c) => outcome(c, { date: '2026-12-26', proceedings: 'By the senior', nextDate: '2027-01-20' })],
      ['corrected', (c) => void (c.hearings[0].proceedings = 'Notice issued')],
      ['added an older one', (c) => void c.hearings.unshift({ date: '2026-11-01', proceedings: 'Filed' })],
    ];
    for (const [what, change] of changes) {
      window.localStorage.clear();
      const srv = four();
      await startSync('c1', { backend: srv.be, userId: 'u1' });
      await offline(srv, day);
      srv.other('data', (d) => change(find(d, 'D')));
      const theirs = said(srv.case('D'))!;
      await reconnect(srv);
      for (const id of ['A', 'B', 'C']) {
        expect(srv.case(id), `${what}: ${id}`).toMatchObject({ nextHearing: '2027-01-20', status: 'adjourned' });
        expect(said(here(id)), `${what}: ${id}`).toEqual(['Notice isued', `Heard ${id}`]);
      }
      expect(srv.case('D')!.nextHearing, what).toBe('2027-01-20');
      expect(said(srv.case('D')), what).toEqual([...theirs, 'Heard D']);
      expect(getSyncStatus(), what).toMatchObject({ undone: [], cases: [] });
      stopSync();
    }
  });

  it('a case deleted or made private meanwhile costs only that case, and the clerk is told which', async () => {
    const srv = four();
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    await offline(srv, day);
    srv.other('data', (d) => void (d.cases = (d.cases as Case[]).filter((c) => c.id !== 'B') as never[]));
    await reconnect(srv);
    expect((srv.rows.data.data.cases as Case[]).map((c) => [c.id, c.nextHearing])).toEqual([['A', '2027-01-20'], ['C', '2027-01-20'], ['D', '2027-01-20']]);
    expect(getDb().cases.map((c) => c.id)).toEqual(['A', 'C', 'D']);
    expect(srv.rows.data.data.diary).toHaveLength(4); // the note about B, with its date, is not lost
    expect(getSyncStatus().cases).toEqual([{ id: 'B', title: 'Case B', why: 'gone' }]);
    expect(getSyncStatus().undone).toEqual([]);
    // Still there after the app is closed and opened again, until it is read.
    await reopen(srv);
    expect(getSyncStatus().cases).toHaveLength(1);
    dismissCaseNotes('gone');
    await reopen(srv);
    expect(getSyncStatus().cases).toEqual([]);
  });

  it('an edit the clerk may not make is undone on that case alone, and its outcome stays', async () => {
    const srv = four();
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    await offline(srv, () => {
      day();
      updateDb((db) => void (db.cases[1].title = 'Renamed'));
    });
    await reconnect(srv);
    expect(srv.case('B')).toMatchObject({ title: 'Case B', nextHearing: '2027-01-20' });
    expect(srv.case('A')!.nextHearing).toBe('2027-01-20');
    expect(getSyncStatus().cases).toEqual([{ id: 'B', title: 'Case B', why: 'role' }]);
  });
});

describe('a clerk marks a client as reminded', () => {
  const work = (srv: Srv) => offline(srv, () => {
    record('A', '2027-01-20');
    setReminded('B', '2026-12-29', true);
  });

  it('is saved, with the outcomes waiting beside it', async () => {
    const srv = server('clerk', { rule: 'stage1', cases: [kase('A'), kase('B')] });
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    await work(srv);
    await reconnect(srv);
    expect(srv.case('A')!.nextHearing).toBe('2027-01-20');
    expect(srv.case('B')!.remindedFor).toBe('2026-12-29');
    expect(getSyncStatus()).toMatchObject({ undone: [], cases: [] });
  });

  it('on a server that does not accept the mark yet, only the mark is dropped, and the clerk is told', async () => {
    const srv = server('clerk', { rule: 'live', cases: [kase('A'), kase('B')] });
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    await work(srv);
    await reconnect(srv);
    expect(srv.case('A')!.nextHearing).toBe('2027-01-20');
    expect(here('A')!.hearings).toHaveLength(2);
    expect(srv.case('B')!.remindedFor).toBeUndefined();
    expect(getSyncStatus().cases).toEqual([{ id: 'B', title: 'Case B', why: 'role' }]);
  });
});

describe('deleting something added or edited since the last load', () => {
  it('stays deleted when a colleague saved in between', async () => {
    const srv = server('senior');
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    const t = addTask({ title: 'Duplicate', assigneeId: 'u1' });
    await debounce();
    expect(srv.rows.data.data.tasks).toHaveLength(1);
    deleteTask(t.id);
    srv.other('data', (d) => void (d.cases as Case[]).push(kase('Z')));
    await debounce();
    expect(srv.rows.data.data.tasks).toEqual([]);
    expect(getDb().tasks).toEqual([]);
    expect(srv.case('Z')).toBeTruthy();
  });

  it('stays deleted when that happened without signal and the app was closed', async () => {
    const srv = server('senior');
    await startSync('c1', { backend: srv.be, userId: 'u1' });
    const n = addDiary({ text: 'Wrong case', authorId: 'u1', caseId: 'A' });
    await debounce();
    await offline(srv, () => deleteDiary(n.id));
    srv.net.offline = false;
    await reopen(srv);
    expect(getDb().diary).toEqual([]);
    expect(srv.rows.data.data.diary).toEqual([]);
  });
});
