import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeDocs } from '../../src/lib/cloud/merge';
import { BILLING_KEYS, splitDb } from '../../src/lib/cloud/split';
import { addCase, addPayment } from '../../src/lib/mutations';
import { addPromise, autoKeep, changePayment, dueToday, openPromises, overdue, promiseLeft, promiseReminderText, promiseStatus } from '../../src/lib/promises';
import { addFeePromise, promisesDue } from '../../src/lib/promisesStore';
import type { FeeLedger, FeePromise } from '../../src/types';
import { loadSamplePractice } from '../fixtures/samplePractice';

const pr = (id: string, amount: number, dueOn: string, madeOn: string, keptOn?: string): FeePromise => ({ id, amount, dueOn, madeOn, ...(keptOn ? { keptOn } : {}) });
const pay = (date: string, amount: number) => ({ date, amount, mode: 'Cash' as const });
const ledger = (promises: FeePromise[], payments = [] as ReturnType<typeof pay>[]): FeeLedger => ({ caseId: 'c1', agreed: 100000, payments, promises });

describe('promise status', () => {
  const p = pr('a', 5000, '2026-12-05', '2026-11-20');
  it('is upcoming before, today on, overdue after the date', () => {
    expect(promiseStatus(p, '2026-12-04')).toBe('upcoming');
    expect(promiseStatus(p, '2026-12-05')).toBe('today');
    expect(promiseStatus(p, '2026-12-06')).toBe('overdue');
    expect(dueToday(p, '2026-12-05')).toBe(true);
    expect(dueToday(p, '2026-12-06')).toBe(false);
    expect(overdue(p, '2026-12-06')).toBe(true);
    expect(overdue(p, '2026-12-05')).toBe(false);
  });
  it('a kept promise is neither due nor overdue', () => {
    const k = pr('k', 5000, '2026-12-01', '2026-11-20', '2026-11-25');
    expect(promiseStatus(k, '2026-12-09')).toBe('kept');
    expect(overdue(k, '2026-12-09')).toBe(false);
    expect(dueToday(k, '2026-12-01')).toBe(false);
  });
  it('openPromises lists unkept ones by due date', () => {
    const l = ledger([pr('b', 1, '2026-12-09', '2026-11-20'), pr('k', 1, '2026-12-01', '2026-11-20', '2026-11-25'), pr('a', 1, '2026-12-02', '2026-11-20')]);
    expect(openPromises(l).map((x) => x.id)).toEqual(['a', 'b']);
    expect(openPromises({})).toEqual([]);
  });
});

describe('addPromise', () => {
  it('adds without touching the original ledger', () => {
    const l: FeeLedger = { caseId: 'c1', agreed: 1, payments: [] };
    const n = addPromise(l, { id: 'p1', amount: 25000, dueOn: '2026-12-05', note: ' after harvest ' }, '2026-11-24');
    expect(l.promises).toBeUndefined();
    expect(n.promises).toEqual([{ id: 'p1', amount: 25000, dueOn: '2026-12-05', madeOn: '2026-11-24', note: 'after harvest', paidBefore: [] }]);
  });
  it('rejects a zero amount or a missing date', () => {
    const l: FeeLedger = { caseId: 'c1', agreed: 1, payments: [] };
    expect(() => addPromise(l, { id: 'x', amount: 0, dueOn: '2026-12-05' }, '2026-11-24')).toThrow();
    for (const dueOn of ['', '0026-12-05', '2026-02-30', '2026-12-05T09:00:00+05:00']) expect(() => addPromise(l, { id: 'x', amount: 5, dueOn }, '2026-11-24'), dueOn).toThrow('Choose the date');
  });
});

describe('autoKeep', () => {
  it('keeps a promise covered by a later payment, with that payment date', () => {
    const out = autoKeep(ledger([pr('a', 25000, '2026-12-05', '2026-11-20')], [pay('2026-12-02', 25000)]));
    expect(out[0].keptOn).toBe('2026-12-02');
  });
  it('ignores payments from before the promise was made', () => {
    const out = autoKeep(ledger([pr('a', 25000, '2026-12-05', '2026-11-20')], [pay('2026-11-19', 25000)]));
    expect(out[0].keptOn).toBeUndefined();
  });
  it('counts payments made on the same day, after the promise', () => {
    const noted = addPromise(ledger([]), { id: 'a', amount: 10000, dueOn: '2026-12-05' }, '2026-11-20');
    expect(autoKeep({ ...noted, payments: [pay('2026-11-20', 10000)] })[0].keptOn).toBe('2026-11-20');
  });
  it('adds several smaller payments together', () => {
    const out = autoKeep(ledger([pr('a', 30000, '2026-12-05', '2026-11-20')], [pay('2026-11-22', 10000), pay('2026-11-25', 10000), pay('2026-11-30', 10000)]));
    expect(out[0].keptOn).toBe('2026-11-30');
  });
  it('stays open when payments fall short', () => {
    const out = autoKeep(ledger([pr('a', 30000, '2026-12-05', '2026-11-20')], [pay('2026-11-22', 10000), pay('2026-11-25', 10000)]));
    expect(out[0].keptOn).toBeUndefined();
  });
  it('never counts one payment for two promises', () => {
    const ps = [pr('a', 20000, '2026-12-01', '2026-11-20'), pr('b', 20000, '2026-12-10', '2026-11-20')];
    const one = autoKeep(ledger(ps, [pay('2026-11-28', 25000)]));
    expect(one.find((p) => p.id === 'a')?.keptOn).toBe('2026-11-28');
    expect(one.find((p) => p.id === 'b')?.keptOn).toBeUndefined();
    const two = autoKeep(ledger(ps, [pay('2026-11-28', 25000), pay('2026-12-03', 15000)]));
    expect(two.every((p) => p.keptOn)).toBe(true);
    expect(two.find((p) => p.id === 'b')?.keptOn).toBe('2026-12-03');
  });
  it('an already kept promise keeps its payment, so a newer one cannot reuse it', () => {
    const ps = [pr('a', 20000, '2026-12-01', '2026-11-20', '2026-11-28'), pr('b', 20000, '2026-12-10', '2026-11-25')];
    const out = autoKeep(ledger(ps, [pay('2026-11-28', 20000)]));
    expect(out.find((p) => p.id === 'a')?.keptOn).toBe('2026-11-28');
    expect(out.find((p) => p.id === 'b')?.keptOn).toBeUndefined();
  });
  it('is idempotent and never un-keeps', () => {
    const l = ledger([pr('a', 20000, '2026-12-01', '2026-11-20')], [pay('2026-11-28', 20000)]);
    const once = autoKeep(l);
    const twice = autoKeep({ ...l, promises: once });
    expect(twice).toEqual(once);
    expect(autoKeep({ ...l, payments: [], promises: once })[0].keptOn).toBe('2026-11-28');
  });
  it('does not change the ledger it is given, and handles no promises', () => {
    const l = ledger([pr('a', 20000, '2026-12-01', '2026-11-20')], [pay('2026-11-28', 20000)]);
    autoKeep(l);
    expect(l.promises![0].keptOn).toBeUndefined();
    expect(autoKeep({ payments: [pay('2026-11-28', 1)] })).toEqual([]);
  });
});

describe('a promise noted after a payment on the same day', () => {
  /** The client pays 50,000 today, then promises another 50,000. */
  const noted = () => addPromise(ledger([], [pay('2026-12-27', 50000)]), { id: 'a', amount: 50000, dueOn: '2027-01-10' }, '2026-12-27');
  const then = (...more: ReturnType<typeof pay>[]) => ({ ...noted(), payments: [...noted().payments, ...more] });

  it('is not kept by the money that came first', () => {
    expect(autoKeep(noted())[0].keptOn).toBeUndefined();
    expect(autoKeep(then(pay('2026-12-30', 1000)))[0].keptOn).toBeUndefined();
  });
  it('is kept by the next payment, even one more that day of the same amount', () => {
    expect(autoKeep(then(pay('2027-01-09', 50000)))[0].keptOn).toBe('2027-01-09');
    expect(autoKeep(then(pay('2026-12-27', 50000)))[0].keptOn).toBe('2026-12-27');
  });
  it('stays open after that first payment is corrected, and is not held back once it is deleted', () => {
    const fixed = changePayment(noted(), 0, pay('2026-12-27', 60000));
    expect(fixed.payments[0].amount).toBe(60000);
    expect(fixed.promises![0].keptOn).toBeUndefined();
    const gone = changePayment(noted(), 0);
    expect(gone.payments).toEqual([]);
    expect(autoKeep({ ...gone, payments: [pay('2026-12-27', 50000)] })[0].keptOn).toBe('2026-12-27');
  });
  it('correcting the second of two equal payments that day still leaves the first one out', () => {
    const two = then(pay('2026-12-27', 50000));
    expect(changePayment({ ...two, promises: autoKeep(two) }, 1, pay('2026-12-27', 5000)).promises![0].keptOn).toBeUndefined();
  });
});

describe('an open promise saved before the app remembered which payments came first', () => {
  it('is not kept by a payment of its own day, and nothing of that payment is taken off it', () => {
    const l = ledger([pr('a', 25000, '2026-12-27', '2026-12-20')], [pay('2026-12-20', 25000)]);
    expect(autoKeep(l)[0].keptOn).toBeUndefined();
    expect(promiseLeft(l).get('a')).toBe(25000);
    expect(promiseLeft(ledger([pr('a', 40000, '2026-12-27', '2026-12-20')], [pay('2026-12-20', 25000), pay('2026-12-22', 1000)])).get('a')).toBe(39000);
  });
  it('one already marked kept keeps that payment, so a newer promise cannot reuse it', () => {
    const l = ledger([pr('a', 25000, '2026-12-27', '2026-12-20', '2026-12-20'), pr('b', 25000, '2026-12-28', '2026-12-19')], [pay('2026-12-20', 25000)]);
    expect(autoKeep(l).map((p) => p.keptOn)).toEqual(['2026-12-20', undefined]);
  });
});

describe('a payment corrected or deleted', () => {
  const kept = () => {
    const l = ledger([pr('a', 100000, '2026-12-24', '2026-12-01')], [pay('2026-12-20', 250000)]);
    return { ...l, promises: autoKeep(l) };
  };
  it('opens the promise again when the money left no longer covers it', () => {
    expect(kept().promises[0].keptOn).toBe('2026-12-20');
    expect(changePayment(kept(), 0, pay('2026-12-20', 25000)).promises![0]).toEqual(pr('a', 100000, '2026-12-24', '2026-12-01'));
    expect(changePayment(kept(), 0).promises![0].keptOn).toBeUndefined();
  });
  it('leaves it kept while the money still covers it, and leaves other promises alone', () => {
    expect(changePayment(kept(), 0, pay('2026-12-21', 100000)).promises![0].keptOn).toBe('2026-12-20');
    // "a" was kept first although "b" is due earlier: an unrelated correction must not hand its money to "b".
    const l = ledger([pr('a', 20000, '2026-12-30', '2026-12-01', '2026-12-05'), pr('b', 20000, '2026-12-10', '2026-12-01')], [pay('2026-12-05', 20000), pay('2026-12-06', 500)]);
    expect(changePayment(l, 1, pay('2026-12-06', 700)).promises!.map((p) => p.keptOn)).toEqual(['2026-12-05', undefined]);
  });
  it('works on a ledger with no promises, and never changes the one it is given', () => {
    const l: FeeLedger = { caseId: 'c1', agreed: 1, payments: [pay('2026-12-05', 5)] };
    expect(changePayment(l, 0)).toEqual({ caseId: 'c1', agreed: 1, payments: [] });
    expect(l.payments).toHaveLength(1);
  });
});

describe('promiseLeft', () => {
  it('takes part payments off, each payment once', () => {
    const l = ledger([pr('a', 50000, '2026-12-20', '2026-12-10'), pr('b', 30000, '2026-12-28', '2026-12-10')], [pay('2026-12-15', 45000)]);
    expect([...promiseLeft(l)]).toEqual([['a', 5000], ['b', 30000]]);
  });
  it('is the whole amount when nothing came, and leaves kept promises out', () => {
    expect([...promiseLeft(ledger([pr('a', 50000, '2026-12-20', '2026-12-10'), pr('k', 1, '2026-12-20', '2026-12-10', '2026-12-11')]))]).toEqual([['a', 50000]]);
    expect(promiseLeft({ payments: [] }).size).toBe(0);
  });
});

describe('promisesDue on the Today page', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-27T06:00:00Z') }));
  afterEach(() => void vi.useRealTimers());

  it('shows a promise noted right after a payment, on its day and later, with what is left of it', () => {
    localStorage.clear();
    loadSamplePractice({ empty: true });
    const { id } = addCase({ title: 'X v. Y', caseNo: '1/2026', category: 'Civil', courtId: 'lhc', filedOn: '2026-01-05' });
    addPayment(id, { date: '2026-12-27', amount: 50000, mode: 'Cash' });
    addFeePromise(id, { amount: 50000, dueOn: '2027-01-10' });
    expect(promisesDue('2027-01-10').map((r) => r.left)).toEqual([50000]);
    addPayment(id, { date: '2027-01-15', amount: 1000, mode: 'Cash' });
    expect(promisesDue('2027-01-20').map((r) => [r.promise.amount, r.left])).toEqual([[50000, 49000]]);
  });
});

describe('promiseReminderText', () => {
  const m = { clientName: 'Bilal Ahmed', caseTitle: 'Ahmed v. Khan', caseNo: 'C.S. 12/2026', amount: 25000, dueOn: '2026-12-05', chamberName: 'Arooj Law Chamber' };
  it('English names the client, amount and date', () => {
    const t = promiseReminderText(m, 'en');
    expect(t).toContain('Bilal');
    expect(t).toContain('Rs 25,000');
    expect(t).toContain('5 Dec 2026');
    expect(t).toContain('Ahmed v. Khan (C.S. 12/2026)');
    expect(t).toContain('Arooj Law Chamber');
    expect(t).not.toMatch(/[؀-ۿ]/);
  });
  it('Urdu is in Urdu script and carries the amount and date', () => {
    const t = promiseReminderText(m, 'ur');
    expect(t).toMatch(/[؀-ۿ]/);
    expect(t).toContain('25,000');
    expect(t).toContain('5 دسمبر 2026');
    expect(t).toContain('Bilal Ahmed');
  });
  it('both = English then Urdu', () => {
    const t = promiseReminderText(m);
    expect(t.indexOf('Assalam-o-Alaikum')).toBeLessThan(t.indexOf('السلام علیکم'));
    expect(t).toContain('\n\n');
  });
  it('after a part payment asks only for what is left', () => {
    const t = promiseReminderText({ ...m, amount: 50000, left: 5000 }, 'en');
    expect(t).toContain('a payment of Rs 50,000 towards your case');
    expect(t).toContain('Rs 45,000 has been received, so Rs 5,000 is left.');
    const ur = promiseReminderText({ ...m, amount: 50000, left: 5000 }, 'ur');
    expect(ur).toContain('45,000 روپے مل چکے ہیں');
    expect(ur).toContain('5,000 روپے باقی ہیں');
    expect(promiseReminderText({ ...m, left: 25000 })).toBe(promiseReminderText(m));
  });
  it('works without a client name, case number or chamber', () => {
    const t = promiseReminderText({ caseTitle: 'X v. Y', amount: 1000, dueOn: '2026-12-05' });
    expect(t).toContain('Assalam-o-Alaikum,');
    expect(t).not.toContain('undefined');
  });
});

describe('cloud sync keeps promises', () => {
  it('billing half passes whole ledgers through, promises included', () => {
    const db = { fees: [ledger([pr('a', 1, '2026-12-01', '2026-11-20')])], expenses: [] } as never;
    const { billing } = splitDb(db);
    expect(BILLING_KEYS.includes('fees')).toBe(true);
    expect((billing.fees[0] as FeeLedger).promises).toHaveLength(1);
  });
  it('merge keeps promises added on either side', () => {
    const base = { fees: [{ caseId: 'c1', agreed: 1, payments: [] }] };
    const local = { fees: [{ caseId: 'c1', agreed: 1, payments: [], promises: [pr('a', 5, '2026-12-01', '2026-11-20')] }] };
    const remote = { fees: [{ caseId: 'c1', agreed: 2, payments: [] }] };
    const m = mergeDocs(base, local, remote) as { fees: FeeLedger[] };
    expect(m.fees[0].agreed).toBe(2);
    expect(m.fees[0].promises?.map((p) => p.id)).toEqual(['a']);
    const flipped = mergeDocs(base, remote, local) as { fees: FeeLedger[] };
    expect(flipped.fees[0].promises?.map((p) => p.id)).toEqual(['a']);
  });
});
