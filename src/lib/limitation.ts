import { addDays } from './dates';

const dayNo = (key: string) => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86_400_000;

export type RemedyKind = 'appeal' | 'application' | 'suit';

export const REMEDY_KINDS: readonly { kind: RemedyKind; label: string }[] = [
  { kind: 'appeal', label: 'Appeals, revisions and reviews' },
  { kind: 'application', label: 'Applications' },
  { kind: 'suit', label: 'Suits' },
];

export interface Remedy {
  id: string;
  label: string;
  /** The period in days, or 0 when it is given in months or years. */
  days: number;
  months?: number;
  years?: number;
  /** How the remedy is grouped in the pickers. */
  kind: RemedyKind;
  basis: string;
  /** When the period starts to run (column 3 of the First Schedule). */
  from: string;
  /** Time spent getting certified copies is excluded (s.12(2), appeals, revisions and reviews). */
  copies: boolean;
}

/**
 * Our reading of the Limitation Act, 1908, First Schedule (official Pakistan Code text, read page by page) — an
 * advocate must check each period before relying on it. Left out on purpose: periods that differ by province
 * (money lent: the Punjab Loans Limitation Act, 1904), execution (s.48 CPC
 * and the omitted Art. 182), and periods courts read in different ways (dower, inheritance, mortgages). The one
 * provincial period kept, pre-emption in Punjab, is named as such.
 */
export const REMEDIES: Remedy[] = [
  {
    id: 'appeal-dc-decree',
    kind: 'appeal',
    label: 'Civil appeal from decree to District Court',
    days: 30,
    basis: 'Limitation Act 1908, Art. 152',
    from: 'The date of the decree or order appealed from',
    copies: true,
  },
  {
    id: 'appeal-hc-decree',
    kind: 'appeal',
    label: 'Civil appeal from decree to High Court',
    days: 90,
    basis: 'Limitation Act 1908, Art. 156',
    from: 'The date of the decree or order appealed from',
    copies: true,
  },
  {
    id: 'civil-revision',
    kind: 'appeal',
    label: 'Civil revision',
    days: 90,
    basis: 'S. 115 CPC 1908',
    from: 'The date of the decision',
    copies: true,
  },
  {
    id: 'crim-appeal-sessions',
    kind: 'appeal',
    label: 'Criminal appeal to Court of Session',
    days: 30,
    basis: 'Limitation Act 1908, Art. 154',
    from: 'The date of the sentence or order appealed from',
    copies: true,
  },
  {
    id: 'crim-appeal-hc',
    kind: 'appeal',
    label: 'Criminal appeal to High Court against conviction',
    days: 60,
    basis: 'Limitation Act 1908, Art. 155',
    from: 'The date of the sentence or order appealed from',
    copies: true,
  },
  {
    id: 'acquittal-appeal-aggrieved',
    kind: 'appeal',
    label: 'Appeal against acquittal by a person aggrieved',
    days: 30,
    basis: 'S. 417(2A) CrPC',
    from: 'The date of the order of acquittal',
    copies: true,
  },
  {
    id: 'acquittal-leave-complainant',
    kind: 'appeal',
    label: 'Special leave to appeal against acquittal by the complainant (case on complaint)',
    days: 60,
    basis: 'S. 417(2), (3) CrPC',
    from: 'The date of the order of acquittal',
    copies: true,
  },
  {
    id: 'acquittal-appeal-government',
    kind: 'appeal',
    label: 'Appeal against acquittal by the Government (Public Prosecutor)',
    days: 0,
    months: 6,
    basis: 'S. 417(1) CrPC; Limitation Act 1908, Art. 157',
    from: 'The date of the order appealed from',
    copies: true,
  },
  {
    id: 'cpla-sc',
    kind: 'appeal',
    label: 'Petition for leave to appeal to Supreme Court',
    days: 60,
    basis: 'Art. 185(3) Constitution / SC Rules 1980',
    from: 'The date of the judgment or order',
    copies: true,
  },
  {
    id: 'appeal-hc-original',
    kind: 'appeal',
    label: 'Appeal from a High Court decree in its original jurisdiction',
    days: 20,
    basis: 'Limitation Act 1908, Art. 151',
    from: 'The date of the decree or order',
    copies: true,
  },
  {
    id: 'review',
    kind: 'appeal',
    label: 'Review of judgment',
    days: 90,
    basis: 'Limitation Act 1908, Art. 173',
    from: 'The date of the decree or order',
    copies: true,
  },
  {
    id: 'set-aside-exparte',
    kind: 'application',
    label: 'Setting aside an ex parte decree (by the defendant)',
    days: 30,
    basis: 'Limitation Act 1908, Art. 164',
    from: 'The date of the decree, or, where the summons was not duly served, when the applicant learns of the decree',
    copies: false,
  },
  {
    id: 'restore-dismissal',
    kind: 'application',
    label: 'Restoring a suit dismissed for default (by the plaintiff)',
    days: 30,
    basis: 'Limitation Act 1908, Art. 163',
    from: 'The date of the dismissal',
    copies: false,
  },
  {
    id: 'leave-to-defend-o37',
    kind: 'application',
    label: 'Leave to appear and defend a summary suit (Order XXXVII CPC)',
    days: 10,
    basis: 'Limitation Act 1908, Art. 159',
    from: 'When the summons is served',
    copies: false,
  },
  {
    id: 'lr-plaintiff',
    kind: 'application',
    label: 'Bringing legal representatives of a deceased plaintiff or appellant on record',
    days: 90,
    basis: 'Limitation Act 1908, Art. 176',
    from: 'The date of the death',
    copies: false,
  },
  {
    id: 'lr-defendant',
    kind: 'application',
    label: 'Bringing legal representatives of a deceased defendant or respondent on record',
    days: 90,
    basis: 'Limitation Act 1908, Art. 177',
    from: 'The date of the death',
    copies: false,
  },
  {
    id: 'set-aside-award',
    kind: 'application',
    label: 'Setting aside or remitting an arbitration award',
    days: 30,
    basis: 'Limitation Act 1908, Art. 158',
    from: 'The date of service of the notice of filing of the award',
    copies: false,
  },
  {
    id: 'suit-specific-performance',
    kind: 'suit',
    label: 'Suit for specific performance of a contract',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 113',
    from: 'The date fixed for performance, or, if none, when the plaintiff has notice that performance is refused',
    copies: false,
  },
  {
    id: 'suit-contract-breach',
    kind: 'suit',
    label: 'Suit for compensation for breach of a contract (not registered)',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 115',
    from: 'When the contract is broken (for a continuing breach, when it ceases)',
    copies: false,
  },
  {
    id: 'restore-review',
    kind: 'application',
    label: 'Restoring a review application dismissed for non-appearance',
    days: 15,
    basis: 'Limitation Act 1908, Art. 160',
    from: 'When the application for review is rejected',
    copies: false,
  },
  {
    id: 'readmit-appeal',
    kind: 'application',
    label: 'Readmitting an appeal dismissed for want of prosecution',
    days: 30,
    basis: 'Limitation Act 1908, Art. 168',
    from: 'The date of the dismissal',
    copies: false,
  },
  {
    id: 'rehear-appeal-exparte',
    kind: 'application',
    label: 'Re-hearing an appeal heard ex parte',
    days: 30,
    basis: 'Limitation Act 1908, Art. 169',
    from: 'The date of the decree in appeal, or, where notice of the appeal was not duly served, when the applicant has knowledge of the decree',
    copies: false,
  },
  {
    id: 'pauper-appeal',
    kind: 'application',
    label: 'Leave to appeal as a pauper',
    days: 30,
    basis: 'Limitation Act 1908, Art. 170',
    from: 'The date of the decree appealed from',
    copies: false,
  },
  {
    id: 'set-aside-execution-sale',
    kind: 'application',
    label: 'Setting aside a sale in execution of a decree',
    days: 30,
    basis: 'Limitation Act 1908, Art. 166',
    from: 'The date of the sale',
    copies: false,
  },
  {
    id: 'execution-obstruction',
    kind: 'application',
    label: 'Complaining of resistance or obstruction to delivery of possession in execution',
    days: 30,
    basis: 'Limitation Act 1908, Art. 167',
    from: 'The date of the resistance or obstruction',
    copies: false,
  },
  {
    id: 'lr-set-aside-order',
    kind: 'application',
    label: 'By a legal representative, setting aside an order or judgment made in their absence',
    days: 60,
    basis: 'Limitation Act 1908, Art. 171',
    from: 'The date of the order or judgment',
    copies: false,
  },
  {
    id: 'file-award',
    kind: 'application',
    label: 'Filing an arbitration award in court',
    days: 90,
    basis: 'Limitation Act 1908, Art. 178',
    from: 'The date of service of the notice of making of the award',
    copies: false,
  },
  {
    id: 'application-residuary',
    kind: 'application',
    label: 'Application for which no other period is provided',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 181',
    from: 'When the right to apply accrues',
    copies: false,
  },
  {
    id: 'suit-possession-s9',
    kind: 'suit',
    label: 'Suit for possession under s.9 Specific Relief Act (dispossession)',
    days: 0,
    months: 6,
    basis: 'Limitation Act 1908, Art. 3',
    from: 'When the dispossession occurs',
    copies: false,
  },
  {
    id: 'suit-preemption-punjab',
    kind: 'suit',
    label: 'Pre-emption suit (Punjab)',
    days: 0,
    months: 4,
    basis: 'Punjab Pre-emption Act 1991, s.30',
    from: 'Registration of the sale deed; or attestation of the mutation; or physical possession by the vendee; or, if none of these, the pre-emptor’s knowledge of the sale',
    copies: false,
  },
  {
    id: 'suit-govt-order',
    kind: 'suit',
    label: 'Suit to set aside an act or order of a government officer',
    days: 0,
    years: 1,
    basis: 'Limitation Act 1908, Art. 14',
    from: 'The date of the act or order',
    copies: false,
  },
  {
    id: 'suit-false-imprisonment',
    kind: 'suit',
    label: 'Suit for compensation for false imprisonment',
    days: 0,
    years: 1,
    basis: 'Limitation Act 1908, Art. 19',
    from: 'When the imprisonment ends',
    copies: false,
  },
  {
    id: 'suit-injury',
    kind: 'suit',
    label: 'Suit for compensation for any other injury to the person',
    days: 0,
    years: 1,
    basis: 'Limitation Act 1908, Art. 22',
    from: 'When the injury is committed',
    copies: false,
  },
  {
    id: 'suit-malicious-prosecution',
    kind: 'suit',
    label: 'Suit for compensation for malicious prosecution',
    days: 0,
    years: 1,
    basis: 'Limitation Act 1908, Art. 23',
    from: 'When the plaintiff is acquitted, or the prosecution is otherwise terminated',
    copies: false,
  },
  {
    id: 'suit-libel',
    kind: 'suit',
    label: 'Suit for compensation for libel',
    days: 0,
    years: 1,
    basis: 'Limitation Act 1908, Art. 24',
    from: 'When the libel is published',
    copies: false,
  },
  {
    id: 'suit-slander',
    kind: 'suit',
    label: 'Suit for compensation for slander',
    days: 0,
    years: 1,
    basis: 'Limitation Act 1908, Art. 25',
    from: 'When the words are spoken, or, if they are not actionable in themselves, when the special damage results',
    copies: false,
  },
  {
    id: 'suit-goods-price',
    kind: 'suit',
    label: 'Suit for the price of goods sold and delivered (no fixed credit period)',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 52',
    from: 'The date of the delivery of the goods',
    copies: false,
  },
  {
    id: 'suit-pronote-demand',
    kind: 'suit',
    label: 'Suit on a promissory note or bill payable on demand',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 73',
    from: 'The date of the bill or note',
    copies: false,
  },
  {
    id: 'suit-cancel-instrument',
    kind: 'suit',
    label: 'Suit to cancel or set aside an instrument',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 91',
    from: 'When the facts entitling the plaintiff to have the instrument cancelled or set aside become known to them',
    copies: false,
  },
  {
    id: 'suit-forgery-declaration',
    kind: 'suit',
    label: 'Suit to declare the forgery of an instrument issued or registered',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 92',
    from: 'When the issue or registration becomes known to the plaintiff',
    copies: false,
  },
  {
    id: 'suit-fraud',
    kind: 'suit',
    label: 'Suit to set aside a decree obtained by fraud, or other relief on the ground of fraud',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 95',
    from: 'When the fraud becomes known to the party wronged',
    copies: false,
  },
  {
    id: 'suit-mistake',
    kind: 'suit',
    label: 'Suit for relief on the ground of mistake',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 96',
    from: 'When the mistake becomes known to the plaintiff',
    copies: false,
  },
  {
    id: 'suit-rent-arrears',
    kind: 'suit',
    label: 'Suit for arrears of rent',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 110',
    from: 'When the arrears become due',
    copies: false,
  },
  {
    id: 'suit-rescission',
    kind: 'suit',
    label: 'Suit for the rescission of a contract',
    days: 0,
    years: 3,
    basis: 'Limitation Act 1908, Art. 114',
    from: 'When the facts entitling the plaintiff to have the contract rescinded first become known to them',
    copies: false,
  },
  {
    id: 'suit-possession-dispossessed',
    kind: 'suit',
    label: 'Suit for possession of immoveable property after dispossession',
    days: 0,
    years: 12,
    basis: 'Limitation Act 1908, Art. 142',
    from: 'The date of the dispossession or discontinuance',
    copies: false,
  },
  {
    id: 'suit-residuary',
    kind: 'suit',
    label: 'Suit for which no other period is provided',
    days: 0,
    years: 6,
    basis: 'Limitation Act 1908, Art. 120',
    from: 'When the right to sue accrues',
    copies: false,
  },
];

/** "90 days", "6 months", "3 years". */
export function periodLabel(r: Pick<Remedy, 'days' | 'months' | 'years'>): string {
  if (r.years) return `${r.years} year${r.years === 1 ? '' : 's'}`;
  if (r.months) return `${r.months} month${r.months === 1 ? '' : 's'}`;
  return `${r.days} days`;
}

/** The same day n months later, or the month's last day if it is shorter (31 August + 6 months = 28/29 February). */
export function addMonths(key: string, n: number): string {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** The same day and month n years later (29 February becomes 28 February). */
export function addYears(key: string, n: number): string {
  return addMonths(key, 12 * n);
}

export function limitationDeadline(orderDateKey: string, remedyId: string, copyDays = 0): { deadlineKey: string; daysTotal: number } {
  const r = REMEDIES.find((x) => x.id === remedyId);
  if (!r) throw new Error('Unknown remedy');
  const extra = r.copies ? Math.max(0, Math.floor(copyDays || 0)) : 0;
  const end = r.years ? addYears(orderDateKey, r.years) : r.months ? addMonths(orderDateKey, r.months) : addDays(orderDateKey, r.days);
  const deadlineKey = addDays(end, extra);
  return { deadlineKey, daysTotal: dayNo(deadlineKey) - dayNo(orderDateKey) };
}
