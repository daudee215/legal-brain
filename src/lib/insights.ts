/**
 * Practice insights: what a senior wants to know about the practice beyond today's list.
 * Which courts adjourn most and how long cases wait between hearings, which open cases have no next date,
 * the oldest pending matters, and fee collection by client. Pure functions over the practice data, so they run
 * the same on the device and in tests.
 */
import type { Case, Client, Court, FeeLedger } from '../types';
import { pktDateKey } from './dates';

/** A hearing counts as adjourned when its note says so (English or Urdu, as lawyers and clerks write it). */
export const ADJOURN_RE = /adjourn|not taken up|no time|leave note|on leave|strike|ملتوی|التوا|ہڑتال|چھٹی/i;

const CLOSED = new Set(['decided', 'disposed']);
export const isOpen = (c: Pick<Case, 'status'>) => !CLOSED.has(c.status);

const DAY = 86_400_000;
const dayNum = (key: string) => Math.floor(Date.parse(`${key.slice(0, 10)}T00:00:00Z`) / DAY);
const validKey = (k: string | undefined): k is string => !!k && /^\d{4}-\d{2}-\d{2}/.test(k) && !Number.isNaN(Date.parse(k.slice(0, 10)));

/** Day numbers of a case's recorded hearings, first to last, and the days from each one to the next. */
const hearingDays = (c: Case) => (c.hearings ?? []).filter((h) => validKey(h.date)).map((h) => dayNum(h.date)).sort((a, b) => a - b);
const gapsOf = (days: number[]) => days.slice(1).map((d, i) => d - days[i]).filter((gap) => gap > 0);
const mean = (n: number[]) => (n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length) : null);

/** Average days from one hearing to the next over every case, or null when no case was heard twice. */
export const averageGap = (cases: Case[]): number | null => mean(cases.flatMap((c) => gapsOf(hearingDays(c))));

/** Hearings recorded between two day keys, both included. */
export function hearingsBetween(cases: Case[], from: string, to: string): number {
  const days = cases.flatMap((c) => (c.hearings ?? []).map((h) => pktDateKey(h.date ?? '')));
  return days.filter((d) => d >= from && d <= to).length;
}

export interface CourtRow {
  courtId: string;
  name: string;
  /** Hearings recorded in this court. */
  hearings: number;
  adjourned: number;
  /** 0–100, rounded. */
  adjournedPct: number;
  /** Average days from one hearing to the next in this court, or null with fewer than two hearings in a case. */
  avgGapDays: number | null;
  openCases: number;
}

/** One row per court that has at least one case, busiest first. */
export function courtInsights(cases: Case[], courts: Pick<Court, 'id' | 'shortName' | 'name'>[]): CourtRow[] {
  const by = new Map<string, { hearings: number; adjourned: number; gaps: number[]; open: number }>();
  for (const c of cases) {
    const row = by.get(c.courtId) ?? { hearings: 0, adjourned: 0, gaps: [], open: 0 };
    if (isOpen(c)) row.open++;
    const days = hearingDays(c);
    row.hearings += days.length;
    row.adjourned += (c.hearings ?? []).filter((h) => validKey(h.date) && ADJOURN_RE.test(h.proceedings ?? '')).length;
    row.gaps.push(...gapsOf(days));
    by.set(c.courtId, row);
  }
  return [...by.entries()]
    .map(([courtId, r]) => {
      const court = courts.find((x) => x.id === courtId);
      return {
        courtId,
        name: court?.shortName || court?.name || courtId,
        hearings: r.hearings,
        adjourned: r.adjourned,
        adjournedPct: r.hearings ? Math.round((100 * r.adjourned) / r.hearings) : 0,
        avgGapDays: mean(r.gaps),
        openCases: r.open,
      };
    })
    .sort((a, b) => b.hearings - a.hearings || b.openCases - a.openCases || a.name.localeCompare(b.name));
}

/** Open cases with no next date, or whose next date has already passed without being recorded. */
export function needsNextDate(cases: Case[], today: string): Case[] {
  const t = dayNum(today);
  return cases
    .filter(isOpen)
    .filter((c) => !validKey(c.nextHearing) || dayNum(c.nextHearing) < t)
    .sort((a, b) => (a.nextHearing ?? '').localeCompare(b.nextHearing ?? '') || a.title.localeCompare(b.title));
}

/**
 * The longest-running open cases, oldest filing first, with how many days they have been pending. A case whose filing
 * date was never given is left out: the date on it is only the day it was added.
 */
export function oldestOpen(cases: Case[], today: string, n = 10): { c: Case; days: number }[] {
  const t = dayNum(today);
  return cases
    .filter((c) => isOpen(c) && !c.filedOnUnknown && validKey(c.filedOn))
    .map((c) => ({ c, days: Math.max(0, t - dayNum(c.filedOn)) }))
    .sort((a, b) => b.days - a.days)
    .slice(0, n);
}

export interface ClientFees {
  clientId: string;
  name: string;
  agreed: number;
  received: number;
  outstanding: number;
  /** How much of the agreed fee has come in, 0–100, rounded. */
  pct: number;
}

/**
 * Fee collection per client across all their cases, most outstanding first. Clients with no agreed fee are left out.
 * What is outstanding is worked out case by case, as on the Dashboard, the statement and the monthly report: money
 * received over the fee of one case does not pay another.
 */
export function feesByClient(fees: FeeLedger[], cases: Pick<Case, 'id' | 'clientId'>[], clients: Pick<Client, 'id' | 'name'>[]): ClientFees[] {
  const by = new Map<string, { agreed: number; received: number; outstanding: number }>();
  for (const f of fees) {
    const clientId = cases.find((c) => c.id === f.caseId)?.clientId;
    if (!clientId) continue;
    const row = by.get(clientId) ?? { agreed: 0, received: 0, outstanding: 0 };
    const agreed = Math.max(0, f.agreed || 0);
    const received = (f.payments ?? []).reduce((s, p) => s + Math.max(0, p.amount || 0), 0);
    row.agreed += agreed;
    row.received += received;
    row.outstanding += Math.max(0, agreed - received);
    by.set(clientId, row);
  }
  return [...by.entries()]
    .filter(([, r]) => r.agreed > 0)
    .map(([clientId, r]) => ({
      clientId,
      name: clients.find((c) => c.id === clientId)?.name ?? '—',
      agreed: r.agreed,
      received: r.received,
      outstanding: r.outstanding,
      pct: Math.round((100 * (r.agreed - r.outstanding)) / r.agreed),
    }))
    .sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));
}

/** Hearings per calendar month for the last `months` months (oldest first), counted from the recorded hearings. */
export function hearingsByMonth(cases: Case[], today: string, months = 12): { month: string; count: number }[] {
  const [y, m] = today.slice(0, 7).split('-').map(Number);
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  const count = new Map(keys.map((k) => [k, 0]));
  for (const c of cases) for (const h of c.hearings ?? []) {
    const k = (h.date ?? '').slice(0, 7);
    if (count.has(k)) count.set(k, (count.get(k) ?? 0) + 1);
  }
  return keys.map((month) => ({ month, count: count.get(month) ?? 0 }));
}
