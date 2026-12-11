/**
 * The clerk's day sheet: every hearing of a day, grouped by court and court room in cause-list order,
 * with the last proceedings and who is appearing, ready to print and fill in by hand at court.
 */
import type { HearingRow } from './repo';
import type { Member } from '../types';

export interface SheetRow {
  caseId: string;
  srNo?: number;
  title: string;
  caseNo: string;
  stage: string;
  last: string;
  counsel: string;
}
export interface SheetGroup {
  court: string;
  /** Court room and bench from the cause list, when known. */
  room: string;
  rows: SheetRow[];
}

/** Hearings of one day (from hearingsOn) grouped by court, then court room; cause-list number order inside each. */
export function daySheet(rows: HearingRow[], members: Pick<Member, 'id' | 'name'>[], day: string): SheetGroup[] {
  const groups = new Map<string, SheetGroup>();
  for (const r of rows) {
    const room = [r.entry?.courtRoom, r.entry?.bench].filter(Boolean).join(' · ');
    const key = `${r.court.id}\n${room}`;
    const g = groups.get(key) ?? { court: r.court.name, room, rows: [] };
    const before = [...r.case.hearings].filter((h) => h.date.slice(0, 10) < day).sort((a, b) => (a.date < b.date ? 1 : -1));
    g.rows.push({
      caseId: r.case.id,
      srNo: r.entry?.srNo,
      title: r.case.title,
      caseNo: r.case.caseNo,
      stage: r.case.stage,
      last: (before[0]?.proceedings ?? '').trim(),
      counsel: r.case.assignedTo
        .map((id) => members.find((m) => m.id === id)?.name)
        .filter(Boolean)
        .join(', '),
    });
    groups.set(key, g);
  }
  const out = [...groups.values()];
  for (const g of out) g.rows.sort((a, b) => (a.srNo ?? 9999) - (b.srNo ?? 9999) || a.title.localeCompare(b.title));
  return out.sort((a, b) => a.court.localeCompare(b.court) || a.room.localeCompare(b.room, undefined, { numeric: true }));
}
