/**
 * Clash detector: the same chamber listed in two different courts too close together to attend both.
 * Pure functions take data in; assignCover writes through updateCase.
 */
import type { Case, Court } from '../types';
import { pktDateKey } from './dates';
import { updateCase } from './mutations';
import { getDb } from './store';

const TWO_HOURS = 2 * 60 * 60 * 1000;
const CLOSED: Case['status'][] = ['decided', 'disposed'];

export interface ClashGroup {
  dayKey: string;
  /** Cases in the clash, earliest first. */
  cases: Case[];
  /** Everyone assigned to any case in the group. */
  members: string[];
  /** Members with two cases of their own that clash with each other — they cannot be in both places. */
  doubleBooked: string[];
  /** True when the people already assigned can attend every case between them, so nobody else has to be sent. */
  covered: boolean;
  /** 'city' when the courts are in different cities (can't attend both that day), else 'time'. */
  reason: 'time' | 'city';
}

const isOpen = (c: Case) => !CLOSED.includes(c.status);

/** Give up looking for a way to cover a very crowded day after this many tries; the alert then stays. */
const MAX_TRIES = 20_000;

/** Can each case be given one of its assigned members so that nobody holds two cases that clash with each other? */
function canCover(cases: Case[], clash: (a: Case, b: Case) => boolean): boolean {
  const order = [...cases].sort((a, b) => a.assignedTo.length - b.assignedTo.length);
  const held: [Case, string][] = [];
  let tries = 0;
  const place = (i: number): boolean => {
    if (i === order.length) return true;
    for (const m of order[i].assignedTo) {
      if (++tries > MAX_TRIES) return false;
      if (held.some(([o, who]) => who === m && clash(o, order[i]))) continue;
      held.push([order[i], m]);
      if (place(i + 1)) return true;
      held.pop();
    }
    return false;
  };
  return place(0);
}

/** Groups of ≥2 open cases listed on `dayKey` (PKT) in different courts, within 2 hours or in different cities. */
export function findClashes(cases: Case[], courts: Court[], dayKey: string): ClashGroup[] {
  const day = cases
    .filter((c) => isOpen(c) && c.nextHearing && pktDateKey(c.nextHearing) === dayKey)
    .sort((a, b) => Date.parse(a.nextHearing!) - Date.parse(b.nextHearing!));
  const city = (c: Case) => courts.find((x) => x.id === c.courtId)?.city ?? '';
  const otherCity = (a: Case, b: Case) => a.courtId !== b.courtId && city(a) !== city(b);
  const clash = (a: Case, b: Case) => a.courtId !== b.courtId && (otherCity(a, b) || Math.abs(Date.parse(a.nextHearing!) - Date.parse(b.nextHearing!)) <= TWO_HOURS);

  // union–find over the day's cases
  const parent = day.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const cityClash = new Set<number>();
  for (let i = 0; i < day.length; i++)
    for (let j = i + 1; j < day.length; j++) {
      const a = day[i];
      const b = day[j];
      if (!clash(a, b)) continue;
      const root = find(j);
      parent[root] = find(i);
      if (otherCity(a, b)) {
        cityClash.add(i);
        cityClash.add(j);
      }
    }

  const groups = new Map<number, number[]>();
  day.forEach((_, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), i]);
  });

  const out: ClashGroup[] = [];
  for (const idx of groups.values()) {
    if (idx.length < 2) continue;
    const gc = idx.map((i) => day[i]);
    const members = [...new Set(gc.flatMap((c) => c.assignedTo))];
    out.push({
      dayKey,
      cases: gc,
      members,
      doubleBooked: members.filter((m) => gc.some((a, i) => a.assignedTo.includes(m) && gc.slice(i + 1).some((b) => b.assignedTo.includes(m) && clash(a, b)))),
      covered: canCover(gc, clash),
      reason: idx.some((i) => cityClash.has(i)) ? 'city' : 'time',
    });
  }
  return out;
}

/** Open cases whose listed date is before `dayKey` — the date passed and nobody recorded what happened. Oldest first. */
export function overdueCases(cases: Case[], dayKey: string): Case[] {
  return cases
    .filter((c) => isOpen(c) && c.nextHearing && pktDateKey(c.nextHearing) < dayKey)
    .sort((a, b) => Date.parse(a.nextHearing!) - Date.parse(b.nextHearing!));
}

/** Send another chamber member to cover a case (adds them to its assigned list). */
export function assignCover(caseId: string, memberId: string) {
  const c = getDb().cases.find((x) => x.id === caseId);
  if (!c) throw new Error('Case not found');
  if (c.assignedTo.includes(memberId)) return;
  updateCase(caseId, { assignedTo: [...c.assignedTo, memberId] });
}
