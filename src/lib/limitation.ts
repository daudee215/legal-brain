import { addDays } from './dates';

const dayNo = (key: string) => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86_400_000;

export interface Remedy {
  id: string;
  label: string;
  /** The period in days, or 0 when it is given in years. */
  days: number;
  years?: number;
  basis: string;
  /** When the period starts to run (column 3 of the First Schedule). */
  from: string;
  /** Time spent getting certified copies is excluded (s.12(2), appeals, revisions and reviews). */
  copies: boolean;
}

/**
 * Our reading of the Limitation Act, 1908, First Schedule (official Pakistan Code text, read page by page) — an
 * advocate must check each period before relying on it. Left out on purpose: periods that differ by province
 * (money lent: the Punjab Loans Limitation Act, 1904) or by who files (appeals against acquittal).
 */
export const REMEDIES: Remedy[] = [
  { id: 'appeal-dc-decree', label: 'Civil appeal from decree to District Court', days: 30, basis: 'Limitation Act 1908, Art. 152', from: 'The date of the decree or order appealed from', copies: true },
  { id: 'appeal-hc-decree', label: 'Civil appeal from decree to High Court', days: 90, basis: 'Limitation Act 1908, Art. 156', from: 'The date of the decree or order appealed from', copies: true },
  { id: 'civil-revision', label: 'Civil revision', days: 90, basis: 'S. 115 CPC 1908', from: 'The date of the decision', copies: true },
  { id: 'crim-appeal-sessions', label: 'Criminal appeal to Court of Session', days: 30, basis: 'Limitation Act 1908, Art. 154', from: 'The date of the sentence or order appealed from', copies: true },
  { id: 'crim-appeal-hc', label: 'Criminal appeal to High Court against conviction', days: 60, basis: 'Limitation Act 1908, Art. 155', from: 'The date of the sentence or order appealed from', copies: true },
  { id: 'cpla-sc', label: 'Petition for leave to appeal to Supreme Court', days: 60, basis: 'Art. 185(3) Constitution / SC Rules 1980', from: 'The date of the judgment or order', copies: true },
  { id: 'appeal-hc-original', label: 'Appeal from a High Court decree in its original jurisdiction', days: 20, basis: 'Limitation Act 1908, Art. 151', from: 'The date of the decree or order', copies: true },
  { id: 'review', label: 'Review of judgment', days: 90, basis: 'Limitation Act 1908, Art. 173', from: 'The date of the decree or order', copies: true },
  { id: 'set-aside-exparte', label: 'Setting aside an ex parte decree (by the defendant)', days: 30, basis: 'Limitation Act 1908, Art. 164', from: 'The date of the decree, or, where the summons was not duly served, when the applicant learns of the decree', copies: false },
  { id: 'restore-dismissal', label: 'Restoring a suit dismissed for default (by the plaintiff)', days: 30, basis: 'Limitation Act 1908, Art. 163', from: 'The date of the dismissal', copies: false },
  { id: 'leave-to-defend-o37', label: 'Leave to appear and defend a summary suit (Order XXXVII CPC)', days: 10, basis: 'Limitation Act 1908, Art. 159', from: 'When the summons is served', copies: false },
  { id: 'lr-plaintiff', label: 'Bringing legal representatives of a deceased plaintiff or appellant on record', days: 90, basis: 'Limitation Act 1908, Art. 176', from: 'The date of the death', copies: false },
  { id: 'lr-defendant', label: 'Bringing legal representatives of a deceased defendant or respondent on record', days: 90, basis: 'Limitation Act 1908, Art. 177', from: 'The date of the death', copies: false },
  { id: 'set-aside-award', label: 'Setting aside or remitting an arbitration award', days: 30, basis: 'Limitation Act 1908, Art. 158', from: 'The date of service of the notice of filing of the award', copies: false },
  { id: 'suit-specific-performance', label: 'Suit for specific performance of a contract', days: 0, years: 3, basis: 'Limitation Act 1908, Art. 113', from: 'The date fixed for performance, or, if none, when the plaintiff has notice that performance is refused', copies: false },
  { id: 'suit-contract-breach', label: 'Suit for compensation for breach of a contract (not registered)', days: 0, years: 3, basis: 'Limitation Act 1908, Art. 115', from: 'When the contract is broken (for a continuing breach, when it ceases)', copies: false },
  { id: 'suit-residuary', label: 'Suit for which no other period is provided', days: 0, years: 6, basis: 'Limitation Act 1908, Art. 120', from: 'When the right to sue accrues', copies: false },
];

/** "90 days", "3 years". */
export function periodLabel(r: Pick<Remedy, 'days' | 'years'>): string {
  return r.years ? `${r.years} year${r.years === 1 ? '' : 's'}` : `${r.days} days`;
}

/** The same day and month n years later (29 February becomes 28 February). */
export function addYears(key: string, n: number): string {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return `${y + n}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export function limitationDeadline(orderDateKey: string, remedyId: string, copyDays = 0): { deadlineKey: string; daysTotal: number } {
  const r = REMEDIES.find((x) => x.id === remedyId);
  if (!r) throw new Error('Unknown remedy');
  const extra = r.copies ? Math.max(0, Math.floor(copyDays || 0)) : 0;
  const end = r.years ? addYears(orderDateKey, r.years) : addDays(orderDateKey, r.days);
  const deadlineKey = addDays(end, extra);
  return { deadlineKey, daysTotal: dayNo(deadlineKey) - dayNo(orderDateKey) };
}
