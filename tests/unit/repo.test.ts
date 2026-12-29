import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { caseStats, hearingLoad, hearingsOn, listCases, upcomingHearings, unreadCount } from '../../src/lib/repo';
import type { Case, Db } from '../../src/types';

function mkCase(p: Partial<Case> & { id: string }): Case {
  return {
    chamberId: 'ch1',
    caseNo: `W.P. ${p.id}/2026`,
    title: `Case ${p.id}`,
    category: 'Civil',
    courtId: 'lhc',
    judge: 'Mr. Justice X',
    stage: 'Arguments',
    status: 'pending',
    filedOn: '2026-01-01',
    clientId: 'c1',
    assignedTo: ['m1'],
    hearings: [],
    ...p,
  };
}

const empty: Db = {
  chamber: { id: 'ch1', name: 'Test', members: [] },
  me: { id: 'm1', name: 'A', email: 'a@x.pk', role: 'senior' },
  courts: [
    { id: 'lhc', name: 'Lahore High Court', shortName: 'LHC', level: 'HC', city: 'Lahore', statusUrl: 'https://lhc.gov.pk' },
    { id: 'sc', name: 'Supreme Court of Pakistan', shortName: 'SC', level: 'SC', city: 'Islamabad', statusUrl: 'https://supremecourt.gov.pk' },
  ],
  clients: [],
  cases: [],
  causeList: [],
  statutes: [],
  templates: [],
  diary: [],
  notifications: [],
  books: [],
  docs: [],
  fees: [],
  tasks: [],
  deadlines: [],
  precedents: [],
  expenses: [],
};

const db: Db = {
  ...empty,
  cases: [
    mkCase({ id: '1', title: 'Ahmed v. State', category: 'Criminal', courtId: 'lhc', nextHearing: '2026-11-23T09:00:00+05:00' }),
    mkCase({ id: '2', title: 'Bano v. Bano', category: 'Family', courtId: 'sc', nextHearing: '2026-11-23T10:00:00+05:00' }),
    mkCase({ id: '3', title: 'Khan v. WAPDA', category: 'Civil', nextHearing: '2026-11-25T09:00:00+05:00', status: 'adjourned' }),
    mkCase({ id: '4', title: 'Old matter', status: 'decided' }),
  ],
  causeList: [
    { date: '2026-11-23', courtId: 'sc', bench: 'Bench-I', courtRoom: '1', srNo: 4, caseId: '2' },
    { date: '2026-11-23', courtId: 'lhc', bench: 'DB-II', courtRoom: '7', srNo: 12, caseId: '1' },
  ],
  notifications: [
    { id: 'n1', date: '2026-11-23', kind: 'hearing', title: 'x', read: false },
    { id: 'n2', date: '2026-11-23', kind: 'news', title: 'y', read: true },
  ],
};

describe('repo', () => {
  it('hearingsOn returns only that day, sorted by court name then srNo', async () => {
    const rows = await hearingsOn('2026-11-23', db);
    expect(rows.map((r) => r.case.id)).toEqual(['1', '2']);
    expect(rows[0].court.shortName).toBe('LHC');
    expect(rows[0].entry?.srNo).toBe(12);
  });
  it('hearingsOn returns [] for an empty db', async () => {
    expect(await hearingsOn('2026-11-23', empty)).toEqual([]);
  });
  it('caseStats totals add up', async () => {
    const s = await caseStats(db);
    expect(s.total).toBe(4);
    expect(Object.values(s.byStatus).reduce((a, b) => a + b, 0)).toBe(4);
    expect(s.byStatus.decided).toBe(1);
    expect(s.byCategory.Family).toBe(1);
    expect(s.byCourt.lhc).toBe(3);
  });
  it('caseStats on empty db is zero', async () => {
    const s = await caseStats(empty);
    expect(s.total).toBe(0);
    expect(s.byStatus.pending).toBe(0);
  });
  it('listCases filters by category', async () => {
    const r = await listCases({ category: 'Family' }, db);
    expect(r.map((c) => c.id)).toEqual(['2']);
  });
  it('listCases text search is case-insensitive', async () => {
    const r = await listCases({ q: 'AHMED' }, db);
    expect(r.map((c) => c.id)).toEqual(['1']);
  });
  it('upcomingHearings returns cases within range ascending', async () => {
    const r = await upcomingHearings('2026-11-24', 7, db);
    expect(r.map((c) => c.id)).toEqual(['3']);
  });
  it('unreadCount counts unread notifications', async () => {
    expect(await unreadCount(db)).toBe(1);
  });
});

describe('hearingsOn after an outcome is recorded', () => {
  it('still lists a case heard that day even though its next date moved on', async () => {
    const moved: Db = {
      ...db,
      cases: [mkCase({ id: '9', nextHearing: '2026-12-07T09:00:00+05:00', hearings: [{ date: '2026-11-23T09:00:00+05:00', proceedings: 'Adjourned.', nextDate: '2026-12-07T09:00:00+05:00' }] })],
    };
    expect((await hearingsOn('2026-11-23', moved)).map((r) => r.case.id)).toEqual(['9']);
    expect((await hearingsOn('2026-12-07', moved)).map((r) => r.case.id)).toEqual(['9']);
  });
});

describe('a decided or disposed case that still holds a next date', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T06:00:00Z') }));
  afterEach(() => void vi.useRealTimers());
  const at = (d: string) => `${d}T09:00:00+05:00`;
  const only = (c: Case): Db => ({ ...db, cases: [c] });
  /** How often it shows in the day's list, the coming week and the workload chart. */
  const shown = async (c: Case, day: string) => [
    (await hearingsOn(day, only(c))).length,
    (await upcomingHearings('2026-12-28', 7, only(c))).length,
    (await hearingLoad(day, 1, only(c)))[0].count,
  ];

  it('is not coming up any more', async () => {
    const before = { date: at('2026-12-01'), proceedings: 'Adjourned', nextDate: at('2026-12-29') };
    for (const status of ['decided', 'disposed'] as const) {
      expect(await shown(mkCase({ id: 'x', status, nextHearing: at('2026-12-29'), hearings: [before] }), '2026-12-29')).toEqual([0, 0, 0]);
      expect(await shown(mkCase({ id: 'y', status, nextHearing: at('2026-12-29') }), '2026-12-29')).toEqual([0, 0, 0]);
    }
    expect(await shown(mkCase({ id: 'z', nextHearing: at('2026-12-29') }), '2026-12-29')).toEqual([1, 1, 1]);
  });

  it('stays in the list of a day it was heard on, or was fixed for and never written up', async () => {
    expect(await hearingsOn('2026-12-28', only(mkCase({ id: 'x', status: 'decided', hearings: [{ date: at('2026-12-28'), proceedings: 'Decided' }] })))).toHaveLength(1);
    expect(await hearingsOn('2026-12-21', only(mkCase({ id: 'y', status: 'disposed', nextHearing: at('2026-12-21') })))).toHaveLength(1);
  });

  it('is not coming up on a later day that an older version wrote up too early', async () => {
    const c = mkCase({ id: 'x', status: 'decided', hearings: [{ date: at('2026-12-29'), proceedings: 'Decided' }] });
    expect(await shown(c, '2026-12-29')).toEqual([0, 0, 0]);
    expect(await shown({ ...c, status: 'pending' }, '2026-12-29')).toEqual([1, 0, 1]);
  });

  it('is not coming up when its last hearing gave no next date either, and is again once it is opened', async () => {
    const c = mkCase({ id: 'x', status: 'decided', nextHearing: at('2026-12-29'), hearings: [{ date: at('2026-10-01'), proceedings: 'Arguments heard' }] });
    expect(await shown(c, '2026-12-29')).toEqual([0, 0, 0]);
    expect(await shown({ ...c, nextHearing: at('2026-12-28') }, '2026-12-28')).toEqual([0, 0, 0]);
    expect(c.nextHearing).toBe(at('2026-12-29'));
    expect(await shown({ ...c, status: 'pending' }, '2026-12-29')).toEqual([1, 1, 1]);
  });
});

describe('a case in a court this copy of the app does not know', () => {
  it('is still listed on its day, as the diary calendar counts it', async () => {
    const one: Db = { ...db, cases: [mkCase({ id: 'g', courtId: 'gb-sac', nextHearing: '2027-01-11T09:00:00+05:00' })] };
    expect((await hearingsOn('2027-01-11', one)).map((r) => r.court.shortName)).toEqual(['GB-SAC']);
    expect((await hearingLoad('2027-01-11', 1, one))[0].count).toBe(1);
  });
});

describe('hearingLoad', () => {
  it('forgets a date that was changed later, so it agrees with the lists', async () => {
    const moved: Db = {
      ...db,
      cases: [mkCase({ id: 'm', nextHearing: '2027-01-20T09:00:00+05:00', hearings: [{ date: '2026-12-21T09:00:00+05:00', proceedings: 'Adjourned', nextDate: '2026-12-30T09:00:00+05:00' }] })],
    };
    expect((await hearingLoad('2026-12-20', 40, moved)).filter((d) => d.count).map((d) => d.date)).toEqual(['2026-12-21', '2027-01-20']);
    expect(await hearingsOn('2026-12-30', moved)).toEqual([]);
  });
});
