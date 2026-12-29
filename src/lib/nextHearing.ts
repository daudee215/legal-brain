import { isRealDate, pktDateKey, pktIso, todayKey } from './dates';
import { updateDb } from './store';
import type { Case } from '../types';

/** 'HH:MM' of a PKT instant, or the 09:00 default when the case has no time yet. */
export function hearingTimeOf(iso?: string): string {
  const m = iso?.match(/T(\d{2}:\d{2})/);
  return m && iso?.endsWith('+05:00') ? m[1] : '09:00';
}

/** The ISO instant for `dayKey` that keeps the case's existing time of day (else 09:00). */
export function nextHearingIso(dayKey: string, current?: string): string {
  return pktIso(dayKey, hearingTimeOf(current));
}

export const isClosed = (c: Pick<Case, 'status'>): boolean => c.status === 'decided' || c.status === 'disposed';

/**
 * A decided or disposed case fixed for a new day (today or later) is open again; otherwise the morning email,
 * clash warnings and overdue list would all leave it out. `was` is its next hearing before the change.
 */
export function reopenForDate(c: Case, was?: string) {
  const day = pktDateKey(c.nextHearing ?? '');
  if (isClosed(c) && day >= todayKey() && day !== pktDateKey(was ?? '')) c.status = 'adjourned';
}

/** The hearing of `day` is already written up: it is in the history, and the case is no longer waiting for that day. */
export function recordedOn(c: Pick<Case, 'hearings' | 'nextHearing'>, day: string): boolean {
  return c.hearings.some((h) => pktDateKey(h.date) === day) && pktDateKey(c.nextHearing ?? '') !== day;
}

/** Set a case's next hearing to `dayKey`, keeping its time of day. Returns false when the case is not found or the date is not a real one. */
export function setNextHearing(caseId: string, dayKey: string): boolean {
  if (!isRealDate(dayKey)) return false;
  let ok = false;
  updateDb((db) => {
    const c = db.cases.find((x) => x.id === caseId);
    if (!c) return;
    const was = c.nextHearing;
    c.nextHearing = nextHearingIso(dayKey, was);
    reopenForDate(c, was);
    ok = true;
  });
  return ok;
}
