/**
 * Data access for the whole app: reads the current practice (this device's copy or the chamber's cloud copy)
 * from store.ts, so pages never touch storage directly.
 */
import { getDb } from './store';
import { addDays, pktDateKey, todayKey } from './dates';
import { isClosed } from './nextHearing';
import { searchItems } from './search';
import type { ActivityItem, Case, CaseCategory, CaseStats, CaseStatus, CauseListEntry, Court, Db, FeeLedger } from '../types';
import { CASE_STATUSES } from '../types';

export interface CaseFilter {
  status?: CaseStatus;
  category?: CaseCategory;
  courtId?: string;
  q?: string;
}

export async function listCases(f: CaseFilter = {}, db: Db = getDb()): Promise<Case[]> {
  let rows = db.cases.filter(
    (c) =>
      (!f.status || c.status === f.status) &&
      (!f.category || c.category === f.category) &&
      (!f.courtId || c.courtId === f.courtId),
  );
  if (f.q) {
    const names = new Map(db.clients.map((x) => [x.id, x.name]));
    rows = searchItems(rows, f.q, (c) => [c.title, c.caseNo, c.fileNo ?? '', c.category, c.judge, c.stage, names.get(c.clientId) ?? '']);
  }
  return rows;
}

export async function getCase(id: string, db: Db = getDb()) {
  return db.cases.find((c) => c.id === id);
}
export async function getCourt(id: string, db: Db = getDb()) {
  return db.courts.find((c) => c.id === id);
}
export async function listCourts(db: Db = getDb()) {
  return db.courts;
}
export async function getClient(id: string, db: Db = getDb()) {
  return db.clients.find((c) => c.id === id);
}
export async function listClients(db: Db = getDb()) {
  return db.clients;
}

/** Cause-list entries saved for the chamber (court room / serial number per case and day). */
export async function listCauseList(db: Db = getDb()): Promise<CauseListEntry[]> {
  return db.causeList;
}

export interface HearingRow {
  case: Case;
  entry?: CauseListEntry;
  court: Court;
}

/**
 * The day a case is fixed for, or ''. A decided or disposed case is not coming up, whatever date it still holds. The
 * date itself is not touched, so a case closed by mistake is listed again as soon as it is opened. A day already past
 * stays in its list, as the record of it.
 */
function fixedFor(c: Case): string {
  const day = pktDateKey(c.nextHearing ?? '');
  return isClosed(c) && day >= todayKey() ? '' : day;
}
/** An older Munshi Mode could write up a hearing on a day still to come. A closed case is not listed ahead for that either. */
const mayList = (c: Case, day: string, today: string): boolean => !isClosed(c) || day <= today;

/** A court this copy of the app does not know (a colleague's newer one added it): its hearings must still be listed. */
const unknownCourt = (id: string): Court => ({ id, name: id, shortName: id.toUpperCase(), level: 'District', city: '', statusUrl: '' });

export async function hearingsOn(dayKey: string, db: Db = getDb()): Promise<HearingRow[]> {
  const rows: HearingRow[] = [];
  const today = todayKey();
  for (const c of db.cases) {
    const listed = !!dayKey && mayList(c, dayKey, today) && (fixedFor(c) === dayKey || c.hearings.some((h) => pktDateKey(h.date) === dayKey));
    if (!listed) continue;
    const court = db.courts.find((x) => x.id === c.courtId) ?? unknownCourt(c.courtId || '?');
    const entry = db.causeList.find((e) => e.caseId === c.id && e.date === dayKey);
    rows.push({ case: c, entry, court });
  }
  return rows.sort(
    (a, b) => a.court.shortName.localeCompare(b.court.shortName) || (a.entry?.srNo ?? 999) - (b.entry?.srNo ?? 999),
  );
}

export async function upcomingHearings(fromKey: string, days: number, db: Db = getDb()): Promise<Case[]> {
  const end = addDays(fromKey, days);
  return db.cases
    .filter((c) => {
      const k = fixedFor(c);
      return k >= fromKey && k < end;
    })
    .sort((a, b) => (a.nextHearing! < b.nextHearing! ? -1 : 1));
}

export async function caseStats(db: Db = getDb()): Promise<CaseStats> {
  const byStatus = Object.fromEntries(CASE_STATUSES.map((s) => [s, 0])) as Record<CaseStatus, number>;
  const byCategory: CaseStats['byCategory'] = {};
  const byCourt: Record<string, number> = {};
  for (const c of db.cases) {
    byStatus[c.status]++;
    byCategory[c.category] = (byCategory[c.category] ?? 0) + 1;
    byCourt[c.courtId] = (byCourt[c.courtId] ?? 0) + 1;
  }
  return { total: db.cases.length, byStatus, byCategory, byCourt };
}

export async function listStatutes(db: Db = getDb()) {
  return db.statutes;
}
export async function getStatute(id: string, db: Db = getDb()) {
  return db.statutes.find((s) => s.id === id);
}
export async function listTemplates(db: Db = getDb()) {
  return db.templates;
}
/** Templates the practice's members made from their own drafts (private ones only for their maker). */
export async function listUserTemplates(db: Db = getDb()) {
  return db.userTemplates ?? [];
}
export async function getTemplate(id: string, db: Db = getDb()) {
  return db.templates.find((t) => t.id === id) ?? db.userTemplates?.find((t) => t.id === id);
}
export async function listDiary(dayKey?: string, db: Db = getDb()) {
  const rows = dayKey ? db.diary.filter((d) => pktDateKey(d.date) === dayKey) : db.diary;
  return [...rows].sort((a, b) => (a.date < b.date ? 1 : -1));
}
export async function listNotifications(db: Db = getDb()) {
  return [...db.notifications].sort((a, b) => (a.date < b.date ? 1 : -1));
}
export async function unreadCount(db: Db = getDb()) {
  return db.notifications.filter((n) => !n.read).length;
}
export async function listBooks(ownerId: string, db: Db = getDb()) {
  return db.books.filter((b) => b.ownerId === ownerId);
}
export async function listDocs(folder?: string, db: Db = getDb()) {
  return folder ? db.docs.filter((d) => d.folder === folder) : db.docs;
}
export async function listCaseDocs(caseId: string, db: Db = getDb()) {
  return db.docs.filter((d) => d.caseId === caseId);
}
export async function listCaseDiary(caseId: string, db: Db = getDb()) {
  return db.diary.filter((d) => d.caseId === caseId).sort((a, b) => (a.date < b.date ? 1 : -1));
}
export async function listMembers(db: Db = getDb()) {
  return db.chamber.members;
}
/**
 * Everything a page reads, fetched through the functions above.
 */
export async function snapshot(db: Db = getDb()) {
  const me = await getMe(db);
  return {
    me,
    chamber: await getChamber(db),
    courts: await listCourts(db),
    cases: await listCases({}, db),
    clients: await listClients(db),
    statutes: await listStatutes(db),
    templates: await listTemplates(db),
    userTemplates: await listUserTemplates(db),
    diary: await listDiary(undefined, db),
    notifications: await listNotifications(db),
    books: await listBooks(me.id, db),
    docs: await listDocs(undefined, db),
    fees: db.fees,
    settings: db.settings ?? [],
  };
}
export type Snapshot = Awaited<ReturnType<typeof snapshot>>;

export async function getChamber(db: Db = getDb()) {
  return db.chamber;
}
export async function getMe(db: Db = getDb()) {
  return db.me;
}

export interface FeeRow extends FeeLedger {
  received: number;
  outstanding: number;
}
function toRow(l: FeeLedger): FeeRow {
  const received = l.payments.reduce((a, p) => a + p.amount, 0);
  return { ...l, received, outstanding: Math.max(0, l.agreed - received) };
}

/** The fee agreed for one case and what has been paid against it, or undefined if no fee is recorded. */
export async function getFeeLedger(caseId: string, db: Db = getDb()): Promise<FeeRow | undefined> {
  const l = db.fees.find((f) => f.caseId === caseId);
  return l ? toRow(l) : undefined;
}

/** Chamber-wide fee totals plus one row per case, largest outstanding first. */
export async function feeSummary(db: Db = getDb()) {
  const rows = db.fees
    .map((l) => ({ ...toRow(l), case: db.cases.find((c) => c.id === l.caseId) }))
    .filter((r): r is FeeRow & { case: Case } => !!r.case)
    .sort((a, b) => b.outstanding - a.outstanding);
  const sum = (f: (r: FeeRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  return { agreed: sum((r) => r.agreed), received: sum((r) => r.received), outstanding: sum((r) => r.outstanding), rows };
}

/** Number of cases listed per day (hearings held and next dates), one bucket per day. */
export async function hearingLoad(fromKey: string, days: number, db: Db = getDb()): Promise<{ date: string; count: number }[]> {
  const perDay = new Map<string, Set<string>>();
  const add = (k: string, caseId: string) => {
    if (!k) return;
    if (!perDay.has(k)) perDay.set(k, new Set());
    perDay.get(k)!.add(caseId);
  };
  const today = todayKey();
  for (const c of db.cases) {
    add(fixedFor(c), c.id);
    // Not h.nextDate: that date may have been changed since, and then no case is listed on it.
    for (const h of c.hearings) {
      const day = pktDateKey(h.date);
      if (mayList(c, day, today)) add(day, c.id);
    }
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(fromKey, i);
    return { date, count: perDay.get(date)?.size ?? 0 };
  });
}

/** What happened in the chamber up to and including the day `upTo`, newest first. */
export async function recentActivity(upTo: string, limit: number, db: Db = getDb()): Promise<ActivityItem[]> {
  const items: ActivityItem[] = [];
  const titles = new Map(db.cases.map((c) => [c.id, c.title]));
  const title = (id?: string) => titles.get(id ?? '') ?? '';
  for (const c of db.cases)
    for (const h of c.hearings) items.push({ date: h.date, kind: 'hearing', title: c.title, detail: h.proceedings, href: `/app/case/?id=${c.id}` });
  for (const e of db.diary)
    items.push({ date: e.date, kind: 'diary', title: e.caseId ? title(e.caseId) : 'Diary note', detail: e.text, href: '/app/diary/' });
  for (const f of db.docs)
    items.push({ date: f.uploadedOn, kind: 'document', title: f.name, detail: f.caseId ? title(f.caseId) : f.folder, href: '/app/documents/' });
  for (const l of db.fees)
    for (const p of l.payments)
      items.push({
        date: p.date,
        kind: 'payment',
        title: `Rs ${p.amount.toLocaleString('en-PK')} received`,
        detail: `${title(l.caseId)} · ${p.mode}`,
        href: `/app/case/?id=${l.caseId}`,
      });
  // Each day is worked out once: doing it inside the sort froze the Dashboard of a large practice.
  return items
    .map((item) => ({ item, day: pktDateKey(item.date) }))
    .filter((x) => x.day <= upTo)
    .sort((a, b) => (a.day === b.day ? (a.item.date < b.item.date ? 1 : -1) : a.day < b.day ? 1 : -1))
    .slice(0, limit)
    .map((x) => x.item);
}
