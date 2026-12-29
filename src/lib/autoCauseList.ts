/**
 * Automatic cause lists: the deploy job (scripts/causelists) publishes the courts' lists as static JSON under
 * /cause-lists/ on this same site. This module downloads the days that matter, matches them against the
 * chamber's cases ON THIS DEVICE (nothing about the practice is sent anywhere) and sorts the results into:
 *  - same-day matches: the case is on the list for the day the diary already shows → court room / serial
 *    number are saved automatically (seniors and juniors only);
 *  - other-day matches: listed on a different day than the diary says → shown for a one-tap date update;
 *  - possible matches: only the party name was found, or the number with other parties → shown for a one-tap confirmation;
 *  - dropped: saved from an earlier issue of a list, and no longer on the newer one → shown, never cleared by itself.
 */
import { matchCauseList, matchEntries, otherParties, parseCaseNo, type CauseListHit, type ListEntry, type SavedEntry } from './causeList';
import { pktDateKey } from './dates';
import type { Case, CauseListEntry } from '../types';

export interface DayFile {
  court: string;
  date: string;
  fetchedAt: string;
  source?: string;
  entries?: ListEntry[];
  lines?: string[];
  /** Parts of the court (a seat, a courtroom) the last fetch could not read. */
  missing?: string[];
}
export interface IndexRow {
  court: string;
  date: string;
  count: number;
  fetchedAt: string;
  path: string;
  missing?: string[];
}
export interface IndexFile {
  generatedAt: string;
  files: IndexRow[];
  /** What the last try for a court and day brought: 'none' = the court has no list, 'failed' = its site could not be read. */
  checks?: { court: string; date: string; at: string; result: string }[];
}

/** The parts of a court that could not be read, by name: the first five, and how many more. */
export const partNames = (missing: string[]): string => `${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` (+${missing.length - 5})` : ''}`;

export interface Finding {
  caseId: string;
  court: string;
  /** Day of the list the case was found in. */
  date: string;
  hit: CauseListHit;
  /** Day the diary has for the case (undefined = no next date). */
  diaryDay?: string;
  /** The case is on the list for its diary day too: this is an earlier listing to know about, not a changed date. */
  also?: boolean;
}

/** A case whose saved court room and serial number came from an earlier issue of a list that no longer has it. */
export interface Dropped {
  caseId: string;
  court: string;
  date: string;
  /** When the newer list was fetched. */
  fetchedAt: string;
  entry: CauseListEntry;
}

export interface Analysis {
  /** Same-day matches whose court room / serial number are not yet saved. */
  toSave: { date: string; hits: CauseListHit[] }[];
  /** Same-day matches (saved or not), per list day. */
  sameDay: Finding[];
  otherDay: Finding[];
  possible: Finding[];
  dropped: Dropped[];
}

export const ACTIVE = (c: Case) => c.status !== 'decided' && c.status !== 'disposed';

/** Courts the chamber has live cases in. */
export function relevantCourts(cases: Case[]): string[] {
  return [...new Set(cases.filter(ACTIVE).map((c) => c.courtId))];
}

/** Index rows worth downloading: today onwards, for the given courts. */
export function wantedFiles(index: IndexFile | null, courts: string[], today: string): IndexRow[] {
  if (!index?.files) return [];
  return index.files.filter((f) => courts.includes(f.court) && f.date >= today && /^[a-z][a-z0-9-]*\/\d{4}-\d{2}-\d{2}\.json$/.test(f.path));
}

export const findingKey = (f: Pick<Finding, 'caseId' | 'date'>) => `${f.caseId}|${f.date}`;
export const droppedKey = (d: Pick<Dropped, 'caseId' | 'date'>) => `off|${d.caseId}|${d.date}`;

/**
 * The case may still be in the file, in a form the matcher does not read ("CM/1/65790/19"). A row that is plainly
 * another case with the same number (another year, or other parties) does not count: small numbers are used again and again.
 */
function mentions(f: DayFile, c: Case): boolean {
  const no = parseCaseNo(c.caseNo);
  if (!no) return false;
  const re = new RegExp(`(?:^|\\D)0*${no.number}(?:\\D|$)`);
  const rows: ListEntry[] = f.entries ?? (f.lines ?? []).map((l) => ({ caseNo: l }));
  return rows.some((e) => {
    if (!re.test(e.caseNo)) return false;
    const read = /^CM\//i.test(e.caseNo) ? null : parseCaseNo(e.caseNo);
    if (read?.number !== no.number) return true;
    return read.year === no.year && !otherParties(c.title, e.title ?? '');
  });
}

function sameEntry(e: CauseListEntry | undefined, h: CauseListHit): boolean {
  return !!e && e.courtRoom === (h.courtRoom ?? '') && e.srNo === (h.srNo ?? 0) && e.bench === (h.bench ?? '');
}

/** Match every downloaded day against the chamber's cases and sort the results (see the module comment). */
export function analyse(files: DayFile[], cases: Case[], causeList: SavedEntry[], today: string, dismissed: Set<string> = new Set()): Analysis {
  const strong = new Map<string, Finding[]>();
  const weak = new Map<string, Finding[]>();
  const out: Analysis = { toSave: [], sameDay: [], otherDay: [], possible: [], dropped: [] };
  const active = cases.filter(ACTIVE);
  const savedFor = (caseId: string, date: string) => causeList.find((e) => e.caseId === caseId && e.date === date);
  for (const f of [...files].filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date))) {
    const inCourt = active.filter((c) => c.courtId === f.court);
    if (!inCourt.length) continue;
    const hits = f.entries ? matchEntries(f.entries, inCourt) : matchCauseList((f.lines ?? []).join('\n'), inCourt, { day: f.date });
    for (const c of inCourt) {
      const hit = hits.find((h) => h.caseId === c.id);
      const diaryDay = c.nextHearing ? pktDateKey(c.nextHearing) : undefined;
      const heard = c.hearings.some((h) => pktDateKey(h.date) === f.date);
      if (!hit) {
        const entry = savedFor(c.id, f.date);
        const older = !!entry?.fetchedAt && entry.fetchedAt < f.fetchedAt && !f.missing?.length;
        const d = entry && older && { caseId: c.id, court: f.court, date: f.date, fetchedAt: f.fetchedAt, entry };
        if (d && diaryDay === f.date && !heard && !mentions(f, c) && !dismissed.has(droppedKey(d))) out.dropped.push(d);
        continue;
      }
      // The hearing of that day is over and recorded: its list has nothing more to say about the next date.
      if (heard && (hit.kind === 'possible' || diaryDay !== f.date)) continue;
      const finding: Finding = { caseId: c.id, court: f.court, date: f.date, hit: { ...hit, fetchedAt: hit.fetchedAt ?? f.fetchedAt }, diaryDay };
      const map = hit.kind === 'matched' ? strong : weak;
      map.set(c.id, [...(map.get(c.id) ?? []), finding]);
    }
  }

  const save = new Map<string, CauseListHit[]>();
  const shown = new Set<string>();
  for (const [caseId, list] of strong) {
    const same = list.find((f) => f.date === f.diaryDay);
    if (same) {
      out.sameDay.push(same);
      const saved = savedFor(caseId, same.date);
      const newer = !!saved?.fetchedAt && saved.fetchedAt > (same.hit.fetchedAt ?? '');
      if (!newer && !sameEntry(saved, same.hit)) save.set(same.date, [...(save.get(same.date) ?? []), same.hit]);
    }
    const other = list.find((f) => !dismissed.has(findingKey(f)) && (!same || f.date < same.date));
    if (other) out.otherDay.push(same ? { ...other, also: true } : other);
    if (same || other) shown.add(caseId);
  }
  for (const [caseId, list] of weak) {
    if (shown.has(caseId)) continue;
    const f = list.find((x) => {
      // Already confirmed on this device or another one (a saved entry for that day), unless a newer list moved it.
      const saved = savedFor(caseId, x.date);
      const moved = !!saved?.fetchedAt && saved.fetchedAt < (x.hit.fetchedAt ?? '') && !sameEntry(saved, x.hit);
      return (!saved || moved) && !dismissed.has(findingKey(x));
    });
    if (f) out.possible.push(f);
  }
  out.toSave = [...save].map(([date, hits]) => ({ date, hits }));
  return out;
}

/* ------------------------------ download (same origin, cached in memory) ------------------------------ */

export interface Downloaded {
  index: IndexFile | null;
  files: DayFile[];
  /** When the index was last read successfully (or first tried, if it never was). */
  checkedAt: string;
  /** The index could not be read now. With an `index` from before, this is the last good check. */
  indexFailed: boolean;
  /** Published lists that could not be downloaded: nothing was compared with them, or only with an older copy. */
  failed: IndexRow[];
}

/** True when every list that matters was read, so "none of my cases" can be believed. */
export const complete = (d: Downloaded): boolean => !d.indexFailed && d.failed.length === 0;

const fileCache = new Map<string, DayFile>();

/**
 * Fetch /cause-lists/index.json and the wanted day files. Never throws: what could not be read is named in
 * `indexFailed` and `failed`, and the copies in `before` (the last download) stand in for it.
 */
export async function download(courts: string[], today: string, fetchImpl: typeof fetch = fetch, before: Downloaded | null = null): Promise<Downloaded> {
  let checkedAt = new Date().toISOString();
  let index: IndexFile | null = null;
  try {
    const res = await fetchImpl('/cause-lists/index.json', { cache: 'no-cache' });
    if (res.ok) index = (await res.json()) as IndexFile;
  } catch {
    /* offline */
  }
  const indexFailed = !Array.isArray(index?.files);
  if (indexFailed) {
    index = before?.index ?? null;
    if (index && before) checkedAt = before.checkedAt;
  }
  const files: DayFile[] = [];
  const failed: IndexRow[] = [];
  for (const row of wantedFiles(index, courts, today)) {
    const key = `${row.path}@${row.fetchedAt}`;
    let day = fileCache.get(key);
    if (!day) {
      try {
        const res = await fetchImpl(`/cause-lists/${row.path}`, { cache: 'no-cache' });
        const got = res.ok ? ((await res.json()) as DayFile) : undefined;
        if (got && got.court === row.court && got.date === row.date) {
          fileCache.set(key, got);
          day = got;
        }
      } catch {
        /* offline or a half-published deploy */
      }
    }
    if (!day) {
      failed.push(row);
      day = before?.files.find((f) => f.court === row.court && f.date === row.date);
    }
    if (day) files.push(day);
  }
  return { index, files, checkedAt, indexFailed, failed };
}
