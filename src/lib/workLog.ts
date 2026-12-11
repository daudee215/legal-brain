/**
 * Chamber file numbers and the time and work log on each case.
 *
 * File numbers run per year of filing: 2027/001, 2027/002 ... so a clerk can write the number on the
 * physical file and find the case again from it.
 */
import type { Case, Member, WorkEntry } from '../types';

const FILE_RE = /^(\d{4})\/(\d+)$/;

/** The next free file number for the year, after the highest one already used. */
export function nextFileNo(cases: Pick<Case, 'fileNo'>[], year: number): string {
  let max = 0;
  for (const c of cases) {
    const m = c.fileNo && FILE_RE.exec(c.fileNo);
    if (m && Number(m[1]) === year) max = Math.max(max, Number(m[2]));
  }
  return `${year}/${String(max + 1).padStart(3, '0')}`;
}

/** File numbers for cases that have none, oldest filing first, each in the series of its filing year. */
export function numbersForOldCases(cases: Pick<Case, 'id' | 'fileNo' | 'filedOn'>[]): Map<string, string> {
  const out = new Map<string, string>();
  const taken = cases.map((c) => ({ fileNo: c.fileNo }));
  const missing = cases.filter((c) => !c.fileNo).sort((a, b) => (a.filedOn < b.filedOn ? -1 : a.filedOn > b.filedOn ? 1 : 0));
  for (const c of missing) {
    const year = Number(c.filedOn.slice(0, 4)) || new Date().getFullYear();
    const no = nextFileNo(taken, year);
    taken.push({ fileNo: no });
    out.set(c.id, no);
  }
  return out;
}

export const totalMinutes = (work: WorkEntry[] | undefined) => (work ?? []).reduce((a, w) => a + w.minutes, 0);

/** Hours and minutes, for display: 150 -> { h: 2, m: 30 }. */
export const hm = (minutes: number) => ({ h: Math.floor(minutes / 60), m: minutes % 60 });

/** Minutes logged per person between two day keys (inclusive), most first. */
export function minutesByPerson(cases: Pick<Case, 'work'>[], members: Pick<Member, 'id' | 'name'>[], from: string, to: string) {
  const by = new Map<string, number>();
  for (const c of cases) for (const w of c.work ?? []) if (w.date >= from && w.date <= to) by.set(w.by, (by.get(w.by) ?? 0) + w.minutes);
  return [...by.entries()]
    .map(([id, minutes]) => ({ id, name: members.find((m) => m.id === id)?.name ?? '—', minutes }))
    .sort((a, b) => b.minutes - a.minutes);
}

/** Parse what someone typed as time spent: "1:30", "1.5", "90m", "2h", "45". Plain numbers are minutes. */
export function parseDuration(s: string): number | null {
  const t = s.trim().toLowerCase();
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(t))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = /^(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?$/.exec(t))) return Math.round(Number(m[1]) * 60);
  if ((m = /^(\d+)\s*m(?:in(?:utes?|s)?)?$/.exec(t))) return Number(m[1]);
  if ((m = /^(\d+\.\d+)$/.exec(t))) return Math.round(Number(m[1]) * 60);
  if ((m = /^(\d+)$/.exec(t))) return Number(m[1]);
  return null;
}

const cell = (v: string | number) => {
  const s = String(v);
  // Quote every text cell; a leading = + - @ is made inert so a spreadsheet does not run it as a formula.
  return typeof v === 'number' ? s : `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** The case's work log as CSV for a spreadsheet: date, person, minutes, hours, what was done. */
export function workCsv(work: WorkEntry[], members: Pick<Member, 'id' | 'name'>[]): string {
  const rows = [...work].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const lines = [['Date', 'By', 'Minutes', 'Hours', 'Work done'].map(cell).join(',')];
  for (const w of rows) lines.push([cell(w.date), cell(members.find((m) => m.id === w.by)?.name ?? ''), w.minutes, (w.minutes / 60).toFixed(2), cell(w.note)].join(','));
  return lines.join('\r\n') + '\r\n';
}
