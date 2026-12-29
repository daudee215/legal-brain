import { describe, expect, it } from 'vitest';
import { averageGap, courtInsights, feesByClient, hearingsBetween, hearingsByMonth, needsNextDate, oldestOpen } from '../../src/lib/insights';
import type { Case } from '../../src/types';

const kase = (id: string, extra: Partial<Case> = {}): Case => ({
  id,
  chamberId: 'ch',
  caseNo: id,
  title: `Case ${id}`,
  category: 'Civil' as Case['category'],
  courtId: 'lhc',
  judge: '',
  stage: '',
  status: 'pending',
  filedOn: '2025-01-01',
  clientId: 'c1',
  assignedTo: [],
  hearings: [],
  ...extra,
});
const courts = [
  { id: 'lhc', shortName: 'LHC', name: 'Lahore High Court' },
  { id: 'pb-lahore', shortName: 'Lahore Dist.', name: 'District & Sessions Courts Lahore' },
];

describe('practice insights', () => {
  it('counts hearings, adjournments (English and Urdu) and the average wait per court', () => {
    const rows = courtInsights(
      [
        kase('A', {
          hearings: [
            { date: '2026-01-01', proceedings: 'Adjourned, judge on leave' },
            { date: '2026-01-31', proceedings: 'Arguments heard' },
            { date: '2026-03-02', proceedings: 'ملتوی' },
          ],
        }),
        kase('B', { courtId: 'pb-lahore', status: 'decided', hearings: [{ date: '2026-02-01', proceedings: 'Decided' }] }),
      ],
      courts,
    );
    expect(rows[0]).toEqual({ courtId: 'lhc', name: 'LHC', hearings: 3, adjourned: 2, adjournedPct: 67, avgGapDays: 30, openCases: 1 });
    expect(rows[1]).toMatchObject({ courtId: 'pb-lahore', hearings: 1, adjourned: 0, avgGapDays: null, openCases: 0 });
  });

  it('finds open cases with no next date or a date that has passed', () => {
    const cases = [
      kase('none'),
      kase('past', { nextHearing: '2026-12-01' }),
      kase('future', { nextHearing: '2026-12-20' }),
      kase('closed', { status: 'disposed' }),
    ];
    expect(needsNextDate(cases, '2026-12-11').map((c) => c.id).sort()).toEqual(['none', 'past']);
  });

  it('lists the oldest open cases with days pending', () => {
    const r = oldestOpen([kase('new', { filedOn: '2026-12-01' }), kase('old', { filedOn: '2016-12-11' }), kase('shut', { filedOn: '2000-01-01', status: 'decided' })], '2026-12-11');
    expect(r.map((x) => x.c.id)).toEqual(['old', 'new']);
    expect(r[1].days).toBe(10);
  });

  it('does not rank a case whose filing date was never given', () => {
    expect(oldestOpen([kase('old', { filedOn: '2016-12-11' }), kase('unknown', { filedOn: '2015-01-01', filedOnUnknown: true })], '2026-12-11').map((x) => x.c.id)).toEqual(['old']);
  });

  it('adds up fees per client across their cases', () => {
    const cases = [kase('A', { clientId: 'c1' }), kase('B', { clientId: 'c1' }), kase('C', { clientId: 'c2' })];
    const rows = feesByClient(
      [
        { caseId: 'A', agreed: 100000, payments: [{ date: '2026-01-01', amount: 30000, mode: 'Cash' }] },
        { caseId: 'B', agreed: 50000, payments: [{ date: '2026-01-01', amount: 50000, mode: 'Cash' }] },
        { caseId: 'C', agreed: 0, payments: [] },
        { caseId: 'gone', agreed: 1, payments: [] },
      ],
      cases,
      [{ id: 'c1', name: 'Mr Khan' }],
    );
    expect(rows).toEqual([{ clientId: 'c1', name: 'Mr Khan', agreed: 150000, received: 80000, outstanding: 70000, pct: 53 }]);
  });

  it('adds what a client owes case by case, so money on one case never hides debt on another', () => {
    const rows = feesByClient(
      [
        { caseId: 'A', agreed: 200000, payments: [{ date: '2026-01-01', amount: 51000, mode: 'Cash' }] },
        { caseId: 'B', agreed: 0, payments: [{ date: '2026-01-01', amount: 100000, mode: 'Cash' }] },
      ],
      [kase('A'), kase('B')],
      [{ id: 'c1', name: 'Mr Khan' }],
    );
    expect(rows).toEqual([{ clientId: 'c1', name: 'Mr Khan', agreed: 200000, received: 151000, outstanding: 149000, pct: 26 }]);
  });

  it('the average wait counts each gap once, whatever the number of hearings', () => {
    const h = (...days: string[]) => days.map((date) => ({ date, proceedings: '' }));
    const cases = [
      ...Array.from({ length: 10 }, (_, i) => kase(`one${i}`, { hearings: h('2026-05-01') })),
      kase('A', { hearings: h('2026-01-01', '2026-04-11') }),
      kase('B', { courtId: 'pb-lahore', hearings: h('2026-01-01', '2026-01-11', '2026-01-21', '2026-01-31', '2026-02-10') }),
    ];
    expect(averageGap(cases)).toBe(28);
    expect(averageGap([kase('A', { hearings: h('2026-01-01') })])).toBeNull();
  });

  it('counts hearings between two days, both included, and skips a date that cannot be read', () => {
    const days = ['2026-12-26T09:00:00+05:00', '2026-09-27T09:00:00+05:00', '2026-09-26T09:00:00+05:00', '2026-12-27T09:00:00+05:00', '', '2026-13-45'];
    expect(hearingsBetween([kase('A', { hearings: days.map((date) => ({ date, proceedings: '' })) })], '2026-09-27', '2026-12-26')).toBe(2);
  });

  it('counts hearings per month for the last year', () => {
    const r = hearingsByMonth([kase('A', { hearings: [{ date: '2026-12-01', proceedings: '' }, { date: '2026-01-05', proceedings: '' }, { date: '2025-12-31', proceedings: '' }] })], '2026-12-11');
    expect(r).toHaveLength(12);
    expect(r[0]).toEqual({ month: '2026-01', count: 1 });
    expect(r[11]).toEqual({ month: '2026-12', count: 1 });
  });
});
