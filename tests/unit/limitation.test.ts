import { describe, expect, it } from 'vitest';
import { addYears, limitationDeadline, periodLabel, REMEDIES } from '../../src/lib/limitation';

describe('limitationDeadline', () => {
  it('90 days for appeal from decree to High Court', () => {
    expect(limitationDeadline('2026-11-23', 'appeal-hc-decree')).toEqual({ deadlineKey: '2027-02-21', daysTotal: 90 });
  });
  it('adds copy time excluded under s.12', () => {
    expect(limitationDeadline('2026-11-23', 'appeal-hc-decree', 5).deadlineKey).toBe('2027-02-26');
  });
  it('throws for an unknown remedy', () => {
    expect(() => limitationDeadline('2026-11-23', 'nope')).toThrow('Unknown remedy');
  });
  it('keeps the six remedies saved deadlines already use, by id', () => {
    for (const id of ['appeal-dc-decree', 'appeal-hc-decree', 'civil-revision', 'crim-appeal-sessions', 'crim-appeal-hc', 'cpla-sc']) {
      expect(REMEDIES.some((r) => r.id === id), id).toBe(true);
    }
    expect(new Set(REMEDIES.map((r) => r.id)).size).toBe(REMEDIES.length);
  });
  it('periods in years end on the same day and month', () => {
    expect(limitationDeadline('2026-03-15', 'suit-specific-performance')).toEqual({ deadlineKey: '2029-03-15', daysTotal: 1096 });
    expect(addYears('2024-02-29', 3)).toBe('2027-02-28');
    expect(periodLabel({ days: 0, years: 6 })).toBe('6 years');
    expect(periodLabel({ days: 30 })).toBe('30 days');
  });
  it('copy time counts only where s.12 excludes it', () => {
    expect(limitationDeadline('2026-11-23', 'review', 5).daysTotal).toBe(95);
    expect(limitationDeadline('2026-11-23', 'set-aside-exparte', 5).daysTotal).toBe(30);
  });
  it('periods read from the First Schedule', () => {
    const period = (id: string) => periodLabel(REMEDIES.find((r) => r.id === id)!);
    expect(period('leave-to-defend-o37')).toBe('10 days'); // Art. 159
    expect(period('appeal-hc-original')).toBe('20 days'); // Art. 151
    expect(period('set-aside-exparte')).toBe('30 days'); // Art. 164
    expect(period('review')).toBe('90 days'); // Art. 173
    expect(period('suit-residuary')).toBe('6 years'); // Art. 120
  });
});
