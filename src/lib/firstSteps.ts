/**
 * First steps for a new chamber: a short checklist on the Dashboard that ticks itself off from the practice data,
 * so a pilot lawyer sees what to do in their first week without a training call.
 */
import type { Db } from '../types';

export interface Step {
  id: 'case' | 'ten' | 'hearing' | 'causeList' | 'letterhead' | 'team' | 'reminders';
  done: boolean;
  href: string;
}

export function firstSteps(
  db: Pick<Db, 'cases' | 'causeList' | 'settings'> & { members?: unknown[] },
  o: { team: boolean; remindersOn: boolean },
): Step[] {
  const p = db.settings?.[0]?.profile ?? {};
  const steps: Step[] = [
    { id: 'case', done: db.cases.length > 0, href: '/app/cases/' },
    { id: 'ten', done: db.cases.length >= 10, href: '/app/settings/' },
    { id: 'hearing', done: db.cases.some((c) => (c.hearings ?? []).length > 0), href: '/app/today/' },
    { id: 'causeList', done: db.causeList.length > 0, href: '/app/cause-list/' },
    { id: 'letterhead', done: !!(p.address || p.phone || p.logo), href: '/app/settings/' },
    { id: 'reminders', done: o.remindersOn, href: '/app/account/' },
  ];
  if (o.team) steps.splice(4, 0, { id: 'team', done: (db.members?.length ?? 0) > 1, href: '/app/chamber/' });
  return steps;
}
