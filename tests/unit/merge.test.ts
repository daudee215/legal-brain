import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeDocs, mergeList, withAdded } from '../../src/lib/cloud/merge';

type R = { id: string; a?: number; b?: number; t?: string };
const key = (r: R) => r.id;

describe('mergeList (three-way, by id)', () => {
  const base: R[] = [{ id: '1', a: 1, b: 1 }, { id: '2', a: 2 }];

  it('keeps additions from both sides', () => {
    const local = [...base, { id: 'L' }];
    const remote = [...base, { id: 'R' }];
    expect(mergeList(base, local, remote, key).map(key)).toEqual(['1', '2', 'R', 'L']);
  });

  it('applies a remote edit when local did not touch the record', () => {
    const remote = [{ id: '1', a: 9, b: 1 }, base[1]];
    expect(mergeList(base, base, remote, key)[0]).toEqual({ id: '1', a: 9, b: 1 });
  });

  it('merges different fields edited on each side', () => {
    const local = [{ id: '1', a: 5, b: 1 }, base[1]];
    const remote = [{ id: '1', a: 1, b: 7 }, base[1]];
    expect(mergeList(base, local, remote, key)[0]).toEqual({ id: '1', a: 5, b: 7 });
  });

  it('same field edited on both sides: local (the newest action here) wins', () => {
    const local = [{ id: '1', a: 5, b: 1 }, base[1]];
    const remote = [{ id: '1', a: 6, b: 1 }, base[1]];
    expect(mergeList(base, local, remote, key)[0].a).toBe(5);
  });

  it('a delete on one side wins when the other side did not edit it', () => {
    expect(mergeList(base, [base[1]], base, key).map(key)).toEqual(['2']);
    expect(mergeList(base, base, [base[1]], key).map(key)).toEqual(['2']);
  });

  it('an edit beats a delete (never lose someone’s work)', () => {
    const local = [{ id: '1', a: 3, b: 1 }, base[1]];
    const remote = [base[1]];
    expect(mergeList(base, local, remote, key).map(key)).toContain('1');
  });

  it('a list changed on one side only is taken from that side; who a case is assigned to stays one value', () => {
    type C = { id: string; hearings: string[]; assignedTo: string[] };
    const c = (hearings: string[], assignedTo: string[]): C[] => [{ id: 'c', hearings, assignedTo }];
    expect(mergeList(c(['h1'], ['a']), c(['h1', 'h2'], ['a']), c(['h1'], ['a']), (x) => x.id)[0].hearings).toEqual(['h1', 'h2']);
    expect(mergeList(c([], ['a']), c([], ['b']), c([], ['c']), (x) => x.id)[0].assignedTo).toEqual(['b']);
  });
});

describe('hearings, payments, work and promises inside one record', () => {
  type P = { date: string; amount: number; note?: string };
  const p = (amount: number, note?: string): P => ({ date: '2026-12-01', amount, ...(note ? { note } : {}) });
  const merged = (base: unknown[], local: unknown[], remote: unknown[], key = 'payments') => {
    const f = (x: unknown[]) => ({ fees: [{ caseId: 'k', [key]: x }] });
    return (mergeDocs(f(base), f(local), f(remote)) as { fees: Record<string, unknown[]>[] }).fees[0][key];
  };

  it('both additions are kept: the server’s first, in its order', () => {
    expect(merged([p(1)], [p(1), p(2)], [p(1), p(3), p(4)])).toEqual([p(1), p(3), p(4), p(2)]);
  });
  it('the same addition on both sides is one entry, and two equal payments of one side stay two', () => {
    expect(merged([p(1)], [p(1), p(2)], [p(1), p(2)])).toEqual([p(1), p(2)]);
    expect(merged([p(1)], [p(1), p(1)], [p(1), p(3)])).toEqual([p(1), p(3), p(1)]);
    // Also when the other side has removed the entry before it meanwhile.
    expect(merged([p(1)], [p(1), p(2)], [p(2)])).toEqual([p(2)]);
    expect(merged(['a'], ['a', 'b'], ['b'], 'tags')).toEqual(['b']);
    expect(merged(['a'], ['b'], ['a', 'c'], 'tags')).toEqual(['c', 'b']);
  });
  it('a correction here and an addition there are both kept, also the other way round', () => {
    expect(merged([p(1), p(2)], [p(9), p(2)], [p(1), p(2), p(3)])).toEqual([p(9), p(2), p(3)]);
    expect(merged([p(1), p(2)], [p(1), p(2), p(3)], [p(9), p(2)])).toEqual([p(9), p(2), p(3)]);
  });
  it('a delete goes through beside an addition, but a correction beats a delete', () => {
    expect(merged([p(1), p(2)], [p(2)], [p(1), p(2), p(3)])).toEqual([p(2), p(3)]);
    expect(merged([p(1), p(2)], [p(1), p(2), p(3)], [p(2)])).toEqual([p(2), p(3)]);
    expect(merged([p(1), p(2)], [p(2)], [p(1), p(9)])).toEqual(expect.arrayContaining([p(9)]));
  });
  it('an entry with an id corrected on both sides is merged; one without keeps both versions', () => {
    const w = (minutes: number, note: string) => ({ id: 'w', minutes, note });
    expect(merged([w(1, 'a')], [w(2, 'a')], [w(1, 'b')], 'work')).toEqual([w(2, 'b')]);
    expect(merged([p(1)], [p(2)], [p(3)])).toEqual([p(3), p(2)]);
  });
  it('two equal payments made on two devices are both kept, and no receipt number is given again', () => {
    const [mine, theirs] = [{ ...p(5), id: 'a', no: 2 }, { ...p(5), id: 'b', no: 2 }];
    expect(merged([p(1)], [p(1), mine], [p(1), theirs])).toEqual([p(1), theirs, mine]);
    const ledger = (payments: unknown[], lastReceipt?: number) => ({ fees: [{ caseId: 'k', payments, ...(lastReceipt ? { lastReceipt } : {}) }] });
    const last = (l: object, r: object) => (mergeDocs(ledger([p(1)]), l as never, r as never) as { fees: { lastReceipt?: number }[] }).fees[0].lastReceipt;
    // The other side added two and deleted the newer one: number 3 was given.
    expect(last(ledger([p(1), mine], 2), ledger([p(1), theirs], 3))).toBe(3);
    expect(last(ledger([p(1), theirs], 3), ledger([p(1), mine], 2))).toBe(3);
    expect((withAdded({ payments: [mine], lastReceipt: 2 }, { payments: [theirs], lastReceipt: 4 }) as { lastReceipt: number }).lastReceipt).toBe(4);
  });
  it('an old payment that only got its receipt number here is still the same payment there', () => {
    const numbered = { ...p(2), no: 2 };
    // Here the first was deleted, so the second got its number; there the second was corrected, or left alone.
    expect(merged([p(1), p(2)], [numbered], [p(1), p(2), p(3)])).toEqual([numbered, p(3)]);
    expect(merged([p(1), p(2)], [numbered], [p(1), p(9)])).toEqual([{ ...p(9), no: 2 }]);
  });
  it('nothing is ever lost or doubled, whatever both sides add', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let i = 0; i < 300; i++) {
      const base = Array.from({ length: rnd(4) }, (_, n) => p(n));
      const [l, r] = [Array.from({ length: rnd(4) }, (_, n) => p(100 + n)), Array.from({ length: rnd(4) }, (_, n) => p(200 + n))];
      const at = rnd(base.length + 1);
      const mine = [...base.slice(0, at), ...l, ...base.slice(at)];
      const out = merged(base, mine, [...base, ...r]) as P[];
      if (r.length) expect(out.slice(0, base.length + r.length)).toEqual([...base, ...r]);
      else expect(out).toEqual(mine);
      expect(out).toHaveLength(base.length + l.length + r.length);
    }
  });
});

it('one hearing whose "what the case was before" differs in two copies is one hearing', () => {
  const heard = (stage: string) => ({ date: '2026-12-20', proceedings: 'Adjourned', undo: { before: { stage }, after: { stage: 'Evidence' } } });
  const c = (...hearings: object[]) => ({ cases: [{ id: 'a', hearings }] });
  const out = mergeDocs(c(), c(heard('Notice')), c(heard('Filing')));
  expect((out.cases as { hearings: unknown[] }[])[0].hearings).toEqual([heard('Filing')]);
  expect(withAdded(c(heard('Notice')).cases[0], c(heard('Filing')).cases[0]).hearings).toHaveLength(1);
});

describe('two people move the same case', () => {
  type K = Record<string, unknown>;
  const h = (date: string, extra: K = {}) => ({ date, proceedings: `Heard ${date}`, ...extra });
  const base: K = { id: 'k', title: 'T', status: 'pending', stage: 'Notice', nextHearing: '2026-12-26', hearings: [h('2026-12-01')] };
  const heard = (date: string, nextHearing: string | undefined, extra: K = {}): K => ({ ...base, status: 'adjourned', nextHearing, hearings: [h('2026-12-01'), h(date)], ...extra });
  const settle = (l: K, r: K) => {
    const clashes: unknown[] = [];
    const out = mergeDocs({ cases: [base] }, { cases: [l] }, { cases: [r] }, clashes as never) as { cases: K[] };
    return { c: out.cases[0], clashes };
  };
  beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-28T10:00:00+05:00') }));
  afterEach(() => void vi.useRealTimers());

  it('the newer hearing decides, whichever side it is on', () => {
    const [older, newer] = [heard('2026-12-26', '2026-12-28'), heard('2026-12-28', '2027-02-10', { stage: 'Arguments' })];
    for (const { c, clashes } of [settle(older, newer), settle(newer, older)]) {
      expect(c).toMatchObject({ nextHearing: '2027-02-10', stage: 'Arguments' });
      expect(clashes).toEqual([]);
    }
  });
  it('the same hearing with two dates: the earlier one to come, and somebody has to check', () => {
    const [a, b] = [heard('2026-12-26', '2027-01-05'), heard('2026-12-26', '2027-01-15')];
    expect(settle(a, b)).toMatchObject({ c: { nextHearing: '2027-01-05' }, clashes: [{ id: 'k', kept: '2027-01-05', other: '2027-01-15' }] });
    expect(settle(b, a)).toMatchObject({ c: { nextHearing: '2027-01-05' }, clashes: [{ kept: '2027-01-05', other: '2027-01-15' }] });
    // A date already past is no use.
    expect(settle(heard('2026-12-26', '2026-12-27'), b).c.nextHearing).toBe('2027-01-15');
  });
  it('a case decided by one and given a date by the other keeps the date, never the date with "decided"', () => {
    const decided = { ...heard('2026-12-26', undefined, { status: 'decided', result: 'won' }), hearings: [h('2026-12-01'), h('2026-12-26', { proceedings: 'Allowed' })] };
    for (const { c, clashes } of [settle(decided, heard('2026-12-26', '2027-01-05')), settle(heard('2026-12-26', '2027-01-05'), decided)]) {
      expect(c).toMatchObject({ nextHearing: '2027-01-05', status: 'adjourned' });
      expect(c).not.toHaveProperty('result');
      expect(c.hearings).toHaveLength(3);
      expect(clashes).toMatchObject([{ kept: '2027-01-05', other: '' }]);
    }
  });
  it('an edit that has nothing to do with the date leaves the other side’s date alone', () => {
    expect(settle({ ...base, title: 'New' }, heard('2026-12-26', '2027-01-05'))).toMatchObject({ c: { title: 'New', nextHearing: '2027-01-05', status: 'adjourned' }, clashes: [] });
  });
  it('deleting the later hearing afterwards goes back to the one the other person recorded', () => {
    const state = (nextHearing: string) => ({ status: 'adjourned', stage: 'Notice', nextHearing });
    const undo = (before: string, after: string) => ({ undo: { before: state(before), after: state(after) } });
    const mine = { ...base, status: 'adjourned', nextHearing: '2027-02-10', hearings: [h('2026-12-01'), h('2026-12-28', undo('2026-12-26', '2027-02-10'))] };
    const theirs = { ...base, status: 'adjourned', nextHearing: '2026-12-28', hearings: [h('2026-12-01'), h('2026-12-26', undo('2026-12-26', '2026-12-28'))] };
    const list = settle(mine, theirs).c.hearings as { undo?: { before: K; after: K } }[];
    expect(list[2].undo).toEqual({ before: state('2026-12-28'), after: state('2027-02-10') });
  });
});

describe('mergeDocs', () => {
  it('merges each collection and tolerates missing ones', () => {
    const base = { cases: [{ id: 'k1', stage: 'A' }], tasks: [] };
    const local = { cases: [{ id: 'k1', stage: 'B' }], tasks: [{ id: 't1' }] };
    const remote = { cases: [{ id: 'k1', stage: 'A' }, { id: 'k2', stage: 'X' }] };
    const m = mergeDocs(base, local, remote) as { cases: { id: string; stage: string }[]; tasks: { id: string }[] };
    expect(m.cases).toEqual([{ id: 'k1', stage: 'B' }, { id: 'k2', stage: 'X' }]);
    expect(m.tasks).toEqual([{ id: 't1' }]);
  });

  it('keys fees by case and cause-list entries by day + case', () => {
    const base = { fees: [{ caseId: 'k1', agreed: 1, payments: [] }], causeList: [] };
    const local = { fees: [{ caseId: 'k1', agreed: 2, payments: [] }], causeList: [{ date: 'd', caseId: 'k1', srNo: 1 }] };
    const remote = { fees: [{ caseId: 'k1', agreed: 1, payments: [{ amount: 5 }] }], causeList: [{ date: 'd', caseId: 'k1', srNo: 3 }] };
    const m = mergeDocs(base, local, remote) as { fees: { agreed: number; payments: unknown[] }[]; causeList: { srNo: number }[] };
    expect(m.fees[0]).toEqual({ caseId: 'k1', agreed: 2, payments: [{ amount: 5 }] });
    expect(m.causeList).toHaveLength(1);
  });
});
