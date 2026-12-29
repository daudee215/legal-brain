import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DICT } from '../../src/lib/i18n-dict';
import { addMonths, addYears, limitationDeadline, periodLabel, REMEDIES, REMEDY_KINDS, startsOutsideOrder } from '../../src/lib/limitation';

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
    // s.12(4): "an application to set aside an award, the time requisite for obtaining a copy of the award shall be excluded"
    expect(limitationDeadline('2026-11-01', 'set-aside-award', 10).deadlineKey).toBe('2026-12-11');
    expect(limitationDeadline('2026-11-01', 'file-award', 10).daysTotal).toBe(90); // s.12(4) does not cover Art. 178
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

describe('more remedies from the First Schedule', () => {
  const period = (id: string) => periodLabel(REMEDIES.find((r) => r.id === id)!);
  it('reads each period as the schedule prints it', () => {
    expect(period('suit-possession-s9')).toBe('6 months'); // Art. 3
    expect(period('suit-malicious-prosecution')).toBe('1 year'); // Art. 23
    expect(period('suit-pronote-demand')).toBe('3 years'); // Art. 73
    expect(period('suit-fraud')).toBe('3 years'); // Art. 95
    expect(period('suit-possession-dispossessed')).toBe('12 years'); // Art. 142
    expect(period('restore-review')).toBe('15 days'); // Art. 160
    expect(period('readmit-appeal')).toBe('30 days'); // Art. 168
    expect(period('lr-set-aside-order')).toBe('60 days'); // Art. 171
    expect(period('application-residuary')).toBe('3 years'); // Art. 181
    expect(period('suit-preemption-punjab')).toBe('4 months'); // Punjab Pre-emption Act, s.30
  });
  it('months end on the same day, or the last day of a shorter month', () => {
    expect(limitationDeadline('2026-03-15', 'suit-possession-s9').deadlineKey).toBe('2026-09-15');
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
    expect(addMonths('2027-08-31', 6)).toBe('2028-02-29');
    expect(addMonths('2026-11-30', 4)).toBe('2027-03-30');
    expect(limitationDeadline('2026-10-31', 'suit-preemption-punjab').deadlineKey).toBe('2027-02-28');
  });
  it('gives every remedy a group and a source, and no copy time to suits', () => {
    for (const r of REMEDIES) {
      expect(REMEDY_KINDS.some((g) => g.kind === r.kind), r.id).toBe(true);
      expect(r.basis.length, r.id).toBeGreaterThan(5);
      if (r.kind === 'suit') expect(r.copies, r.id).toBe(false);
    }
    expect(REMEDIES.length).toBe(53);
  });
});

describe('remedies where a shorter period applies', () => {
  const act = (id: string) => (JSON.parse(readFileSync(join(__dirname, `../../public/statutes/full/${id}.json`), 'utf8')).sections as { no: string; text: string }[]);
  const words = (id: string, no?: string) => act(id).filter((s) => !no || s.no === no).map((s) => s.text).join(' ').replace(/[[\]]/g, '').replace(/\s+/g, ' ');
  const r = (id: string) => REMEDIES.find((x) => x.id === id)!;

  it('a review of a High Court writ or original order is 20 days, and of a small-cause judgment 15', () => {
    expect(limitationDeadline('2026-12-01', 'review-hc-original').deadlineKey).toBe('2026-12-21');
    expect(limitationDeadline('2026-12-01', 'review-small-causes').deadlineKey).toBe('2026-12-16');
    expect(r('review-hc-original')).toMatchObject({ copies: true, basis: 'Limitation Act 1908, Art. 162' });
    expect(r('review-small-causes')).toMatchObject({ copies: true, basis: 'Limitation Act 1908, Art. 161' });
    expect(r('review').label).toMatch(/not .*writ.*small causes.*Supreme Court/i);
    const schedule = words('limitation-1908');
    expect(schedule).toMatch(/173\.— For a review of judgment except in the cases provided for by article 161 and article 162\. Ninety days/);
    expect(schedule).toMatch(/162\.— For a review of judgment by a High Twenty days/);
  });

  it('an appeal against a death sentence is 30 days, not the general 60', () => {
    expect(limitationDeadline('2026-12-01', 'crim-appeal-death').deadlineKey).toBe('2026-12-31');
    expect(r('crim-appeal-death')).toMatchObject({ copies: true, basis: 'Limitation Act 1908, Art. 150' });
    expect(r('crim-appeal-hc').label).toMatch(/CrPC.*not a death sentence/);
    expect(words('limitation-1908')).toMatch(/150\.— .{0,60}from a sentence of death passed by a Court of Session .{0,90} Thirty days \.\. The date of the sentence/);
  });

  it('special courts have their own appeal periods, read from their own laws', () => {
    expect(limitationDeadline('2026-12-01', 'appeal-ata-conviction').deadlineKey).toBe('2026-12-16');
    expect(words('ata-1997')).toContain('within fifteen days of the passing of the sentence');
    expect(limitationDeadline('2026-12-01', 'appeal-banking-court').deadlineKey).toBe('2026-12-31');
    expect(words('firf-2001', '22')).toContain('within thirty days of such judgment, decree, sentence or final order prefer an appeal to the High Court');
    expect(limitationDeadline('2026-12-01', 'appeal-nab-court').deadlineKey).toBe('2026-12-31');
    expect(words('nao-1999', '32')).toContain('within thirty days of the final Judgement and order');
    expect(limitationDeadline('2026-12-01', 'appeal-consumer-court-punjab').deadlineKey).toBe('2026-12-31');
    expect(words('punjab-consumer-2005', '33')).toContain('in the Lahore High Court within 30 days of such order');
    for (const id of ['appeal-ata-conviction', 'appeal-banking-court', 'appeal-nab-court', 'appeal-consumer-court-punjab']) expect(r(id).copies, id).toBe(true); // Limitation Act s.29(2)(a)
    expect(r('appeal-hc-decree').label).toContain('under the CPC');
  });

  it('leave to appeal to the Supreme Court does not claim writ petitions or the replaced 1980 Rules', () => {
    expect(r('cpla-sc').label).toMatch(/not writ petitions.*Federal Constitutional Court/);
    expect(r('cpla-sc').basis).not.toContain('1980');
    expect(words('constitution-1973', '175F')).toContain('made under Article 199 only if the Federal Constitutional Court grants leave to appeal');
  });

  it('warns on every remedy an older countdown may have picked for the wrong case, in both languages', () => {
    for (const id of ['review', 'crim-appeal-hc', 'crim-appeal-death', 'appeal-hc-decree', 'cpla-sc', 'acquittal-appeal-government', 'acquittal-leave-complainant']) expect(r(id).warn, id).toBeTruthy();
    const dict = DICT as Record<string, { en: string; ur: string } | undefined>;
    // The periods the warnings name, from the Acts themselves.
    expect(words('ata-1997', '25')).toMatch(/order of acquittal or a sentence .{0,60}within thirty days of such order/);
    expect(words('ata-1997', '25')).toContain('the complainant may within thirty days present such an appeal');
    expect(words('nao-1999', '32')).toMatch(/Prosecutor General Accountability.*within thirty days/);
    for (const x of REMEDIES) if (x.warn) expect(dict[`lim.warn.${x.warn}`]?.ur, x.id).toMatch(/[؀-ۿ]/);
  });

  it('knows which periods do not run from an order', () => {
    for (const id of ['lr-plaintiff', 'leave-to-defend-o37', 'suit-possession-s9', 'suit-contract-breach']) expect(startsOutsideOrder(r(id)), id).toBe(true);
    for (const id of ['appeal-dc-decree', 'review', 'set-aside-exparte', 'restore-dismissal', 'crim-appeal-death']) expect(startsOutsideOrder(r(id)), id).toBe(false);
  });
});
