/**
 * Judgments shipped as static files, grouped by court or source.
 * The browser fetches the light indexes first and loads the full text when a reader opens.
 */
import type { Judgment } from '../types';
import { isLocked, unlockText } from './caselawLock';
import { listUrl } from './listVersion';

export interface OfficialJudgment extends Judgment {
  /** false when the decision date could not be read and only the year is known */
  dateKnown: boolean;
  words: number;
  /** the source page or original court PDF for this judgment */
  source: string;
  /** attribution for judgments collected from a published library */
  sourceName?: 'Pakistan Case Law';
  /** personal contact numbers were removed from the reader text */
  redacted?: boolean;
  /** the court's PDF file name */
  file: string;
  /** neutral citation(s) given by the court, e.g. "2025 SHC KHI 266" */
  citation?: string;
  /** bench seat, e.g. "Hyderabad" */
  seat?: string;
  /** how the case was disposed of: the court's own record (SHC), else read from the last paragraph (scripts/lib/outcome.mjs) */
  outcome?: string;
  /** sections the judgment cites, most often first, as "crpc-1898:497" (scripts/lib/sections.mjs) */
  sections?: string[];
  /** approved for reporting */
  reported?: boolean;
  /** the summary was written by the court (not the opening lines of the judgment) */
  courtSummary?: boolean;
  /** the court published a scanned image; the text was read by OCR (scripts/ocr-scans.mjs) and will have errors */
  ocr?: boolean;
}

let sectionCounts: Promise<Record<string, number>> | null = null;
/** How many judgments cite each section ("crpc-1898:497" → 1,204), from public/caselaw/sections.json. */
export function loadSectionCounts(): Promise<Record<string, number>> {
  sectionCounts ??= fetch(listUrl('/caselaw/sections.json'))
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, number>>) : {}))
    .catch(() => {
      sectionCounts = null;
      return {};
    });
  return sectionCounts;
}

export interface JudgmentText {
  id: string;
  /** court heading, bench, parties and counsel, line by line */
  header: string[];
  /** the judgment itself, one entry per paragraph */
  body: string[];
}

/** Courts with judgments in the library, in the order they are listed. */
export const LIBRARY_COURTS = [
  { id: 'sc', name: 'Supreme Court of Pakistan', short: 'Supreme Court', site: 'https://www.supremecourt.gov.pk/judgements/' },
  { id: 'shc', name: 'Sindh High Court', short: 'Sindh High Court', site: 'https://caselaw.shc.gov.pk/caselaw/public/home' },
  { id: 'lhc', name: 'Lahore High Court', short: 'Lahore High Court', site: 'https://lhc.gov.pk/reported_judgments' },
  { id: 'ihc', name: 'Islamabad High Court', short: 'Islamabad High Court', site: 'https://mis.ihc.gov.pk/frmJgmnt?jgs=1' },
  { id: 'phc', name: 'Peshawar High Court', short: 'Peshawar High Court', site: 'https://www.peshawarhighcourt.gov.pk/PHCCMS/reportedJudgments.php' },
  { id: 'gbsac', name: 'Supreme Appellate Court, Gilgit-Baltistan', short: 'GB Appellate Court', site: 'https://sacgb.gov.pk/Judgments.html' },
] as const;
export type LibraryCourtId = (typeof LIBRARY_COURTS)[number]['id'];

const PAKISTAN_CASE_LAW_FOLDER = 'pakistancaselaw';
const PAKISTAN_CASE_LAW_ID = /^pcl-\d+$/;

/** The library's list files: one per court, and one for the judgments collected from Pakistan Case Law (of any court). */
export type CourtList = LibraryCourtId | typeof PAKISTAN_CASE_LAW_FOLDER;
export const COURT_LISTS: CourtList[] = [PAKISTAN_CASE_LAW_FOLDER, ...LIBRARY_COURTS.map((c) => c.id)];
export const courtListName = (list: CourtList) => libraryCourt(list)?.name ?? 'Pakistan Case Law';

const lists = new Map<CourtList, Promise<OfficialJudgment[]>>();

/** One court's list, fetched once per page load. A list that failed is asked for again next time. */
export function loadCourtList(list: CourtList): Promise<OfficialJudgment[]> {
  let p = lists.get(list);
  if (!p) {
    p = fetch(listUrl(`/caselaw/${list}/index.json`))
      .then((r) => {
        if (!r.ok) throw new Error(`${list} index ${r.status}`);
        return r.json() as Promise<OfficialJudgment[]>;
      })
      .catch((e) => {
        lists.delete(list);
        throw e;
      });
    lists.set(list, p);
  }
  return p;
}

export const newestFirst = (a: Pick<OfficialJudgment, 'date'>, b: Pick<OfficialJudgment, 'date'>) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

let allPromise: Promise<OfficialJudgment[]> | null = null;

/** Every judgment in the library, newest first: all the lists, about 5 MB. A page that needs less asks for one list, or one judgment's row. */
export function loadOfficialJudgments(): Promise<OfficialJudgment[]> {
  allPromise ??= Promise.all(COURT_LISTS.map(loadCourtList))
    .then((all) => all.flat().sort(newestFirst))
    .catch((e) => {
      allPromise = null; // let the next visit try again
      throw e;
    });
  return allPromise;
}

const ID_RE = new RegExp(`^(${LIBRARY_COURTS.map((court) => court.id).join('|')})-[a-z0-9-]+$`);

export const isOfficialId = (id: string) => ID_RE.test(id) || PAKISTAN_CASE_LAW_ID.test(id);
export const courtOfId = (id: string) => id.slice(0, id.indexOf('-'));
export const libraryCourt = (id: string) => LIBRARY_COURTS.find((c) => c.id === id);
/** The list that holds this judgment, or null when the id is not one of ours. */
export const listOfId = (id: string): CourtList | null => (PAKISTAN_CASE_LAW_ID.test(id) ? PAKISTAN_CASE_LAW_FOLDER : ID_RE.test(id) ? (courtOfId(id) as LibraryCourtId) : null);

/** One judgment's own row (title, bench, date, citation…), from its own court's list only. */
export async function loadJudgmentRow(id: string): Promise<OfficialJudgment | undefined> {
  const list = listOfId(id);
  return list ? (await loadCourtList(list)).find((j) => j.id === id) : undefined;
}

export async function loadJudgmentText(id: string): Promise<JudgmentText | null> {
  const folder = listOfId(id);
  if (!folder) return null;
  const r = await fetch(`/caselaw/${folder}/${id}.json`);
  if (!r.ok) return null;
  const body = (await r.json()) as unknown;
  // On the live site the full text is locked (scripts/lock-caselaw.mjs): fetch this judgment's key, then open it.
  if (isLocked(body)) {
    const { caselawKey } = await import('./cloud/caselawKeys');
    return JSON.parse(await unlockText(body, await caselawKey(id))) as JudgmentText;
  }
  return body as JudgmentText;
}

/** The reader's address; `find` pre-fills "Find in this judgment" and scrolls to the first match. */
export const officialHref = (id: string, find?: string) =>
  `/app/case-law/read/?id=${encodeURIComponent(id)}${find ? `&find=${encodeURIComponent(find)}` : ''}`;

/** "Muhammad Aslam v. The State, Supreme Court of Pakistan, Criminal Petition No. 12 of 2020, decided 3 March 2020" */
export function citationLine(j: Pick<OfficialJudgment, 'title' | 'caseNo' | 'date' | 'dateKnown' | 'courtId' | 'citation'>): string {
  const courtName = libraryCourt(j.courtId)?.name ?? '';
  const when = j.date
    ? j.dateKnown
      ? `decided ${new Date(`${j.date}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`
      : j.date.slice(0, 4)
    : '';
  const parts = [j.title];
  if (j.citation) parts.push(j.citation);
  if (courtName) parts.push(courtName);
  if (j.caseNo && j.caseNo.toLowerCase() !== j.title.toLowerCase()) parts.push(j.caseNo);
  if (when) parts.push(when);
  return parts.join(', ');
}
