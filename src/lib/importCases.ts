/**
 * Import a case register from Excel (.xlsx) or CSV: parse, guess which column is which,
 * match courts and clients, find cases already here, then save the new clients and cases in one go.
 * Whatever cannot be read for certain is reported in the plan, never dropped or guessed in silence.
 */
import type { Case, CaseCategory, Client, Court } from '../types';
import { CASE_CATEGORIES } from '../types';
import { parseCaseNo, plainDigits, sameCaseNo } from './causeList';
import { splitTitle, tokens } from './conflicts';
import { isRealDate, pktDateKey, pktIso, todayKey } from './dates';
import { isClosed, nextHearingIso } from './nextHearing';
import { uid, updateDb } from './store';
import { toWaNumber } from './whatsapp';
import { nextFileNo } from './workLog';

export type Cell = string | number | boolean | Date | null | undefined;

const FIELD_END = /[^\S\r\n]*(?:[,\r\n]|$)/y;

/**
 * RFC 4180-ish CSV: quoted fields, "" escapes, commas/newlines inside quotes, CRLF, BOM. Blank lines dropped.
 * Quotes are marks only when they stand around a whole field. One inside a field (5" pipe), one that never closes, or
 * one whose closing quote is not at the end of a field is text, so it cannot swallow the rows after it.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  /** Where the quotes now open began, and the field before them. */
  let open = { at: 0, field: '' };
  const fieldEnds = (from: number) => {
    FIELD_END.lastIndex = from;
    return FIELD_END.test(src);
  };
  for (let i = 0; i < src.length || quoted; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"' && fieldEnds(i + 1)) quoted = false;
      else if (ch === '"' || i >= src.length) {
        // not a pair around the field: go back and read the first one as text
        i = open.at;
        field = `${open.field}"`;
        quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field.trim() === '') {
      open = { at: i, field };
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== '')).map((r) => r.map((c) => c.trim()));
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** A year written with two digits is at most ten years ahead: 27 is 2027, 98 is 1998. */
function key(y: number, m: number, d: number): string | undefined {
  if (y < 100) y += y <= (new Date().getFullYear() % 100) + 10 ? 2000 : 1900;
  const k = `${y}-${pad(m)}-${pad(d)}`;
  return isRealDate(k) ? k : undefined;
}

export type DateOrder = 'dmy' | 'mdy';

const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])';
/** The same, spelt a little wrong ("Febuary"): only where a day and a year stand beside it, and never "Decided". */
const MONTH_LOOSE = '((?!dec(?:id|is|r|l)|mark|maybe)(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)';
const monthNo = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
const WEEKDAY = /^(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\.?[\s,-]+/i;
const YEAR_FIRST = /^(\d{4})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})(?!\d)/;
const NUMERIC = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})(?!\d)/;
const DAY_MONTH = new RegExp(String.raw`^(\d{1,2})(?:st|nd|rd|th)?(?:\s+of\s+|[\s/.,-]*)${MONTH_LOOSE}[\s/.,-]*(\d{4}|\d{2})(?!\d)`, 'i');
const MONTH_DAY = new RegExp(String.raw`^${MONTH_LOOSE}\.?[\s-]+(\d{1,2})(?:st|nd|rd|th)?[\s,]+(\d{4})(?!\d)`, 'i');
/** A time after the date: "09:30", "T00:00:00.000Z", "(10.30 am)", "9 AM". */
const TIME = /^[\sT,(-]*(?:at\s+)?(?:\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:[ap]\.?\s?m\b\.?|hrs?\b\.?|z\b)?|\d{1,2}(?:\.\d{2})?\s*[ap]\.?\s?m\b\.?)/i;
/** Something after the date that makes it a range or names another date. */
const SECOND_DATE = new RegExp(
  String.raw`^\s*[/.-]?\s*\d|(?:^|\D)\d{1,2}\s*[/.-]\s*\d{1,2}(?!\d)|\b\d{1,2}(?:st|nd|rd|th)?\s*${MONTH}|\b${MONTH}\.?\s*\d{1,2}|(?:\b(?:to|till|until|and|or)|&)\s*\d`,
  'i',
);

/** The cell's text ready to be read as a date: Urdu digits as 0-9, no invisible marks, no leading weekday. */
const tidyDate = (s: string) => plainDigits(s).replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').replace(/\u00A0/g, ' ').trim().replace(WEEKDAY, '');

/**
 * A day key ('YYYY-MM-DD') from a spreadsheet cell. Slashed/dashed/dotted numeric dates are read
 * day-first (dd/mm/yyyy, the Pakistani convention) unless `order` says otherwise. Also '1 Dec 2026', 'Dec 1, 2026',
 * '2026/12/01', Excel serials and Dates. A weekday before it and a time or note after it are allowed; a cell that
 * names two dates is not read.
 */
export function parseDate(v: Cell, order: DateOrder = 'dmy'): string | undefined {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return undefined;
  if (v instanceof Date) return isNaN(v.getTime()) ? undefined : key(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number') {
    if (v < 1 || v > 2958465) return undefined;
    const dt = new Date(Math.round((v - 25569) * 86_400_000));
    return key(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  const s = tidyDate(v);
  let day: string | undefined;
  let m = s.match(YEAR_FIRST);
  if (m) day = key(+m[1], +m[2], +m[3]);
  else if ((m = s.match(NUMERIC))) day = order === 'mdy' ? key(+m[3], +m[1], +m[2]) : key(+m[3], +m[2], +m[1]);
  else if ((m = s.match(DAY_MONTH))) day = key(+m[3], monthNo(m[2]), +m[1]);
  else if ((m = s.match(MONTH_DAY))) day = key(+m[3], monthNo(m[1]), +m[2]);
  if (!m || !day) return undefined;
  return SECOND_DATE.test(s.slice(m[0].length).replace(TIME, '')) ? undefined : day;
}

/** How the whole column writes its dates, judged from the ones that can be read only one way (15/1/2027, 1/15/2027). */
export interface DateColumn {
  /** The order used. */
  order: DateOrder;
  /** Some dates fit only day/month and some only month/day: the lawyer must say which. */
  mixed: boolean;
  /**
   * Real Excel dates that all fall on or before the 12th, beside text dates that never do: Excel with the other
   * country's setting reads 5/12/2026 as 12 May and leaves 15/12/2026 as text.
   */
  swapped: boolean;
  /** An example that fits only day/month, and one that fits only month/day. */
  dayFirst?: string;
  monthFirst?: string;
}

function dateColumn(cells: Cell[]): DateColumn {
  let dayFirst: string | undefined;
  let monthFirst: string | undefined;
  let real = 0;
  let low = 0;
  for (const c of cells) {
    if (c instanceof Date) {
      real++;
      if (c.getUTCDate() <= 12) low++;
    } else if (typeof c === 'string') {
      const m = tidyDate(c).match(NUMERIC);
      if (!m) continue;
      if (+m[1] > 12 && +m[2] <= 12) dayFirst ??= m[0];
      else if (+m[2] > 12 && +m[1] <= 12) monthFirst ??= m[0];
    }
  }
  return {
    order: monthFirst && !dayFirst ? 'mdy' : 'dmy',
    mixed: !!monthFirst && !!dayFirst,
    swapped: real > 0 && low === real && !!(monthFirst || dayFirst),
    dayFirst,
    monthFirst,
  };
}

export function cellText(v: Cell): string {
  if (v === null || v === undefined) return '';
  // also a day parseDate does not accept (in the year 2207), so that it is reported and not lost
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10);
  return String(v).trim();
}

export type Field = 'title' | 'caseNo' | 'court' | 'category' | 'filedOn' | 'nextHearing' | 'client' | 'clientPhone';
export const FIELDS: { id: Field; label: string; required?: boolean }[] = [
  { id: 'title', label: 'Title', required: true },
  { id: 'caseNo', label: 'Case no.' },
  { id: 'court', label: 'Court' },
  { id: 'category', label: 'Category' },
  { id: 'filedOn', label: 'Filed on' },
  { id: 'nextHearing', label: 'Next hearing' },
  { id: 'client', label: 'Client' },
  { id: 'clientPhone', label: 'Client phone' },
];
/** Column index per field; -1 = not imported. */
export type Mapping = Record<Field, number>;

const GUESS: [Field, RegExp][] = [
  ['clientPhone', /(client.*(phone|mobile|cell|contact|number))|^(phone|mobile|cell|contact)( ?no\.?)?$/],
  ['client', /client|party|customer/],
  ['caseNo', /case ?(no|number|#)|^no\.?$|suit ?no|petition ?no|^number$|ref/],
  // "Filing Date", "Date of Institution", but not "Filed by" or "Institution No."
  ['filedOn', /^(?!.*\b(?:by|before|in|no|number|fee|court|year|stage|status|next)\b).*(?:\bfil(?:ed|ing)\b|institut(?:ed|ion))/],
  ['nextHearing', /next|hearing|date/],
  ['court', /court|forum|bench/],
  ['category', /category|type|nature|kind/],
  ['title', /title|case ?name|parties|^case$|matter|name/],
];

/** A heading that says something other than the next date ("Previous Date", "Date of Institution", "Hearing stage"). */
const NOT_NEXT = /prev|last|past|\bfil(?:ed|ing)|instit|order|deci|judge?ment|dispos|adjourned from|regist|receiv|birth|\bfir\b|entry|entered|start|open|updat|purpose|stage|remark|note|status/;

/**
 * The next-hearing column: a heading with "next" wherever it stands; otherwise "hearing", then "date", never one that
 * names a past date. Nothing is chosen (-1) when several could be it, so the lawyer is asked.
 */
function nextHearingColumn(headers: string[], free: (i: number) => boolean): number {
  const cols = headers.map((h, i) => ({ h: h.toLowerCase().trim(), i })).filter((c) => free(c.i));
  const next = cols.find(({ h }) => /^next$|next.*(date|hearing)|(date|hearing).*next/.test(h)) ?? cols.find(({ h }) => /next/.test(h) && !/\bkin\b|step|action|work|purpose|stage|remark|proceed|court/.test(h));
  if (next) return next.i;
  for (const re of [/hearing.*date|date.*hearing/, /hearing/, /date/]) {
    const hits = cols.filter(({ h }) => re.test(h) && !NOT_NEXT.test(h));
    if (hits.length) return hits.length === 1 ? hits[0].i : -1;
  }
  return -1;
}

export function guessMapping(headers: string[]): Mapping {
  const map = Object.fromEntries(FIELDS.map((f) => [f.id, -1])) as Mapping;
  const used = new Set<number>();
  for (const [field, re] of GUESS) {
    const free = (i: number) => !used.has(i);
    const i = field === 'nextHearing' ? nextHearingColumn(headers, free) : headers.findIndex((h, idx) => free(idx) && re.test(h.toLowerCase().trim()));
    if (i >= 0) {
      map[field] = i;
      used.add(i);
    }
  }
  return map;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export interface CourtGuess {
  court?: Court;
  /** The text names this court. False: a guess, or the first district court standing in for one that is not in the list. */
  sure: boolean;
}

/** Court by name or short name, High Court or city; otherwise the first district court. */
export function matchCourt(text: string, courts: Court[]): Court | undefined {
  return findCourt(text, courts).court;
}

/** Words that say what kind of district court it is, or nothing, but not which one. */
const COURT_WORDS = new Set(
  ('the of and in at no room court courts district districts dist distt sessions session civil judge judges judicial magistrate magistrates additional addl adl ' +
    'senior first second third class 1st 2nd 3rd family guardian rent i ii iii iv v 1 2 3 4 5 6 7 8 9 10 asj adj scj cj jm jmic dsj').split(' '),
);
/** Courts of other regions, which are not in the list: never another region's court. */
const NOT_LISTED = /balochistan|baluchistan|quetta|sibi|turbat|khuzdar|gilgit|baltistan|azadjammu|kashmir/;
/** Where each High Court sits; Peshawar's benches are courts of their own in the list. */
const SEATS: [RegExp, string][] = [
  [/lahore|multan|bahawalpur|rawalpindi|punjab/, 'lhc'],
  [/islamabad/, 'ihc'],
  [/sindh|karachi|sukkur|hyderabad|larkana|mirpurkhas/, 'shc'],
  [/peshawar|khyber|pakhtunkhwa|kpk/, 'phc'],
  [/abbott?abad/, 'phc-abbottabad'],
  [/dikhan|deraismail/, 'phc-dikhan'],
  [/mingora|swat|darulqaza/, 'phc-mingora'],
  [/bannu/, 'phc-bannu'],
];

export function findCourt(text: string, courts: Court[]): CourtGuess {
  const standIn: CourtGuess = { court: courts.find((c) => c.level === 'District') ?? courts[0], sure: false };
  // "L.H.C." is one word, "LHC"
  const words = text.toLowerCase().replace(/\b[a-z](?:\.[a-z])+\b\.?/g, (m) => m.replaceAll('.', '')).split(/[^a-z0-9]+/).filter(Boolean);
  const t = words.join('');
  if (!t) return standIn;
  const sure = (court: Court | undefined): CourtGuess => (court ? { court, sure: true } : standIn);

  const exact = courts.find((c) => norm(c.name) === t || norm(c.shortName) === t);
  if (exact) return sure(exact);
  if (NOT_LISTED.test(t) || words.includes('bhc') || words.includes('ajk')) return standIn;
  if (/supreme/.test(t)) return sure(courts.find((c) => c.level === 'SC'));

  /** Named in full or by its letters ("LHC Multan Bench"); the longest such name, so a bench comes before its High Court. */
  const named = (level: Court['level']) =>
    courts
      .filter((c) => c.level === level && (t.includes(norm(c.name)) || (norm(c.shortName).length > 3 ? t.includes(norm(c.shortName)) : words.includes(norm(c.shortName)))))
      .sort((a, b) => norm(b.name).length - norm(a.name).length)[0];
  const fcc = named('FCC');
  if (fcc) return sure(fcc);

  const said = named('HC');
  if (said || /highcourt/.test(t) || words.includes('hc')) {
    const family = (id: string) => id.split('-')[0];
    const seats = SEATS.filter(([re]) => re.test(t)).map(([, id]) => id);
    const parents = said ? [family(said.id)] : [...new Set(seats.map(family))];
    if (parents.length !== 1) return standIn;
    const benches = seats.filter((id) => id !== parents[0] && family(id) === parents[0]);
    return sure(courts.find((c) => c.id === (benches.length === 1 ? benches[0] : (said?.id ?? parents[0]))));
  }

  const district = courts.filter((c) => c.level === 'District');
  const own = (c: Court) => `${c.name} ${c.city}`.toLowerCase().split(/[^a-z0-9]+/);
  const place = words.filter((w) => !COURT_WORDS.has(w));
  let here = district.filter((c) => norm(c.city).length > 2 && t.includes(norm(c.city)));
  // no city: a part of one court's name may still say which ("Malir Courts")
  if (!here.length && place.length) here = district.filter((c) => place.every((w) => own(c).includes(w)));
  if (!here.length) return standIn;
  // "Karachi East", "Islamabad (West)"; then sessions or civil, as said
  const narrow = (keep: (c: Court) => boolean) => {
    const some = here.filter(keep);
    if (some.length) here = some;
  };
  narrow((c) => !!c.name.match(/\((\w+)\)$/) && words.includes(c.name.match(/\((\w+)\)$/)![1].toLowerCase()));
  for (const kind of ['session', 'civil']) if (t.includes(kind)) narrow((c) => norm(c.name).includes(kind));
  return { court: here[0], sure: here.length === 1 && place.every((w) => own(here[0]).includes(w)) };
}

export function matchCategory(text: string): CaseCategory {
  const t = text.toLowerCase();
  return CASE_CATEGORIES.find((c) => t.includes(c.toLowerCase())) ?? (/(crl|crim|bail)/.test(t) ? 'Criminal' : /(writ|w\.p|const)/.test(t) ? 'Constitutional' : 'Civil');
}

/**
 * Excel turns a case number typed as 5/2026 into the month May 2026 (a date, or "May-26" in a CSV): written back as
 * 5/2026. Any other date in that column cannot be put back; it is only marked. Excel shortens 1930-1999 and 2000-2029.
 */
function caseNoOf(v: Cell): { caseNo: string; mended?: boolean } {
  const caseNo = cellText(v);
  if (v instanceof Date && caseNo) return v.getUTCDate() === 1 ? { caseNo: `${v.getUTCMonth() + 1}/${v.getUTCFullYear()}`, mended: true } : { caseNo, mended: false };
  const m = caseNo.match(new RegExp(`^${MONTH}[\\s-](\\d{4}|\\d{2})$`, 'i'));
  if (m) return { caseNo: `${monthNo(m[1])}/${m[2].length === 2 ? `${+m[2] < 30 ? 20 : 19}${m[2]}` : m[2]}`, mended: true };
  return { caseNo, mended: new RegExp(`^\\d{1,2}[\\s-]${MONTH}(?:[\\s-]\\d{2,4})?$`, 'i').test(caseNo) ? false : undefined };
}

export interface PlannedRow {
  title: string;
  caseNo: string;
  courtId: string;
  courtName: string;
  category: CaseCategory;
  /** Filing date; without one the case says it is not known. */
  filedOn?: string;
  nextHearing?: string;
  /** What the next-date cell says, when no date could be read from it. */
  dateText?: string;
  clientName: string;
  clientPhone: string;
}

/** A case of the file that is already in the app: same number and parties, and the same court when the file names one. */
export interface AlreadyHere {
  caseId: string;
  title: string;
  caseNo: string;
  /** Next hearing in the app, and in the file. */
  had?: string;
  date?: string;
  /** The file's date is another day, today or later, and the case is open: it can replace the one in the app. */
  newer: boolean;
}

export interface ImportPlan {
  /** The cases to create. */
  rows: PlannedRow[];
  /** Rows without a title, as they are written: they are not imported. */
  skipped: string[];
  /** How the dates are written, how many were read, and how many of those have passed. */
  dates: DateColumn & { read: number; past: number };
  /** Rows whose next-date cell holds something like a date that could not be read. */
  unread: { title: string; text: string }[];
  /** Rows whose filing date could not be read, or is still to come. */
  filedUnread: { title: string; text: string }[];
  /** Words in the next-date column ("Decided", "-"), with how many rows say each. */
  words: { text: string; n: number }[];
  /** Each court name in the file and the court chosen for it, the doubtful ones first. `key` is for PlanOptions.courtFor. */
  courts: { key: string; text: string; courtId: string; sure: boolean; n: number }[];
  /** Case numbers Excel had turned into dates: put back (`fixed`), or still a date. */
  caseNos: { title: string; caseNo: string; fixed: boolean }[];
  clients: Pick<ClientLinks, 'separate' | 'joined' | 'unsure'>;
  already: AlreadyHere[];
  /** Rows that repeat a case higher up in the file; that case keeps the latest date. */
  repeats: { title: string; caseNo: string }[];
}

export interface PlanOptions {
  /** The lawyer's answer to how dates are written; otherwise judged from the column. */
  order?: DateOrder;
  /** Courts chosen by hand, by the `key` of ImportPlan.courts. */
  courtFor?: Record<string, string>;
  /** Create rows that look like a case already here as new cases. */
  keepDuplicates?: boolean;
  cases?: Case[];
  clients?: Client[];
  today?: string;
}

/** An older filing date is a slip: a cell holding just "2026" is an Excel day number in 1905. */
const FIRST_FILING = '1947-01-01';
const NOT_A_PARTY = new Set(['others', 'other', 'another', 'anr', 'ors', 'etc']);

/** Do two titles name the same parties? Each side of one must be within the other's ("Akram" / "Muhammad Akram etc."). */
function sameParties(a: string, b: string): boolean {
  const names = (s: string) => new Set(tokens(s).filter((w) => !NOT_A_PARTY.has(w)));
  const agree = (x: string, y: string) => {
    const [p, q] = [names(x), names(y)];
    if (!p.size || !q.size) return p.size === q.size;
    return [...p].every((w) => q.has(w)) || [...q].every((w) => p.has(w));
  };
  const [sa, sb] = [splitTitle(a), splitTitle(b)];
  return sa.length > 1 && sb.length > 1 ? agree(sa[0], sb[0]) && agree(sa[1], sb[1]) : agree(a, b);
}

/** Cases that could be the same one share this: number and year; with no number, the title itself. */
function caseKey(c: { caseNo: string; title: string }): string {
  const n = parseCaseNo(c.caseNo);
  if (n) return `${n.number}/${n.year}`;
  return norm(plainDigits(c.caseNo)) || `title ${tokens(c.title).join(' ')}`;
}

/** Same case type as well: "Suit 5/2026" and "Execution 5/2026" are two cases; a bare "5/2026" may be either. */
function sameNumber(a: string, b: string): boolean {
  const [x, y] = [parseCaseNo(a), parseCaseNo(b)];
  if (x?.suffix && y?.suffix && x.suffix !== y.suffix) return false;
  return !x || !y || !x.family || !y.family || sameCaseNo(x, y);
}

/** Turn data rows (header row excluded) into cases to create; rows without a title are skipped. */
export function planImport(rows: Cell[][], mapping: Mapping, courts: Court[], opts: PlanOptions = {}): ImportPlan {
  const get = (r: Cell[], f: Field) => (mapping[f] >= 0 ? r[mapping[f]] : undefined);
  const today = opts.today ?? todayKey();
  const lastYear = Number(today.slice(0, 4)) + 10;
  // One file writes all its dates one way, so both columns help to tell which; swapped days show in one column alone.
  const [next, filed] = (['nextHearing', 'filedOn'] as const).map((f) => rows.map((r) => get(r, f)));
  const column = { ...dateColumn([...next, ...filed]), swapped: dateColumn(next).swapped || dateColumn(filed).swapped };
  const order = opts.order ?? column.order;

  const plan: ImportPlan = {
    rows: [], skipped: [], dates: { ...column, order, read: 0, past: 0 }, unread: [], filedUnread: [], words: [], courts: [], caseNos: [],
    clients: { separate: [], joined: [], unsure: [] }, already: [], repeats: [],
  };
  const courtsSeen = new Map<string, ImportPlan['courts'][number]>();
  const words = new Map<string, number>();
  const here = new Map<string, Case[]>();
  const above = new Map<string, PlannedRow[]>();
  const found = new Map<string, AlreadyHere>();
  const add = <T>(m: Map<string, T[]>, k: string, x: T) => void (m.get(k)?.push(x) ?? m.set(k, [x]));
  for (const c of opts.cases ?? []) add(here, caseKey(c), c);

  for (const r of rows) {
    const title = cellText(get(r, 'title'));
    if (!title) {
      plan.skipped.push(r.map(cellText).filter(Boolean).join(' · '));
      continue;
    }
    const courtText = cellText(get(r, 'court'));
    const courtKey = courtText.toLowerCase();
    let seen = courtsSeen.get(courtKey);
    if (!seen) {
      const g = findCourt(courtText, courts);
      seen = { key: courtKey, text: courtText, courtId: opts.courtFor?.[courtKey] ?? g.court?.id ?? '', sure: g.sure, n: 0 };
      courtsSeen.set(courtKey, seen);
    }
    seen.n++;
    const { courtId } = seen;

    const { caseNo, mended } = caseNoOf(get(r, 'caseNo'));
    if (mended !== undefined) plan.caseNos.push({ title, caseNo, fixed: mended });

    const cell = get(r, 'nextHearing');
    const day = parseDate(cell, order);
    // A hearing in 1905 (a cell holding just "2026") or 2062 is a slip, not a date.
    const nextHearing = day && day >= '2000-01-01' && Number(day.slice(0, 4)) <= lastYear ? day : undefined;
    const written = nextHearing ? '' : cellText(cell);
    const dateText = /\d/.test(plainDigits(written)) ? written : undefined;
    if (dateText) plan.unread.push({ title, text: dateText });
    else if (written) words.set(written, (words.get(written) ?? 0) + 1);

    const filedDay = parseDate(get(r, 'filedOn'), order);
    const filedOn = filedDay && filedDay >= FIRST_FILING && filedDay <= today ? filedDay : undefined;
    const filedText = filedOn ? '' : cellText(get(r, 'filedOn'));
    if (/[\p{L}\p{N}]/u.test(filedText)) plan.filedUnread.push({ title, text: filedText });

    const row: PlannedRow = {
      title,
      caseNo,
      courtId,
      courtName: courts.find((c) => c.id === courtId)?.shortName ?? '',
      category: matchCategory(cellText(get(r, 'category')) || cellText(get(r, 'caseNo'))),
      filedOn,
      nextHearing,
      dateText,
      clientName: cellText(get(r, 'client')),
      clientPhone: cellText(get(r, 'clientPhone')),
    };

    if (!opts.keepDuplicates) {
      const k = caseKey(row);
      const alike = (c: { title: string; caseNo: string }) => sameNumber(c.caseNo, caseNo) && sameParties(c.title, title);
      const same = (c: { title: string; caseNo: string; courtId: string }) => c.courtId === courtId && alike(c);
      // A stand-in court says nothing: the lawyer may have put it right in the app since the last import.
      const guessed = !seen.sure && !opts.courtFor?.[courtKey];
      const old = here.get(k)?.find(same) ?? (guessed ? here.get(k)?.find(alike) : undefined);
      if (old) {
        const had = pktDateKey(old.nextHearing ?? '') || undefined;
        let a = found.get(old.id);
        if (!a) {
          found.set(old.id, (a = { caseId: old.id, title: old.title, caseNo: old.caseNo, had, newer: false }));
          plan.already.push(a);
        }
        if (nextHearing && nextHearing > (a.date ?? '')) a.date = nextHearing;
        a.newer = !!a.date && a.date !== had && a.date >= today && !isClosed(old);
        continue;
      }
      const first = above.get(k)?.find(same);
      if (first) {
        plan.repeats.push({ title, caseNo });
        if (nextHearing && nextHearing > (first.nextHearing ?? '')) first.nextHearing = nextHearing;
        first.filedOn ??= filedOn;
        if (!first.clientName) Object.assign(first, { clientName: row.clientName, clientPhone: row.clientPhone });
        continue;
      }
      add(above, k, row);
    }
    plan.rows.push(row);
  }

  const read = plan.rows.filter((r) => r.nextHearing);
  plan.dates.read = read.length;
  plan.dates.past = read.filter((r) => r.nextHearing! < today).length;
  plan.words = [...words].map(([text, n]) => ({ text, n }));
  plan.courts = [...courtsSeen.values()].sort((a, b) => Number(a.sure) - Number(b.sure));
  const { separate, joined, unsure } = linkClients(plan.rows, opts.clients ?? []);
  plan.clients = { separate, joined, unsure };
  return plan;
}

interface ClientLinks {
  /** For each row: the id of a client already here, the place of a new one in `fresh`, or undefined for no client. */
  of: (string | number | undefined)[];
  fresh: { name: string; phone: string }[];
  /** Phone numbers for clients already here that had none. */
  phones: Map<string, string>;
  /** Names kept as more than one client, because their phone numbers differ. */
  separate: string[];
  /** Names joined to a client already here by the name alone. */
  joined: string[];
  /** Rows with no phone whose name belongs to several clients: nobody can say which, so no client is linked. */
  unsure: { title: string; name: string }[];
}

/**
 * Whose case is each row? The same name with the same phone is one client; so is the same name when one of the two has
 * no phone. The same name with different phones is two people: one must never get news of the other's case.
 */
function linkClients(rows: PlannedRow[], clients: Client[]): ClientLinks {
  const nameKey = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const phoneKey = (s: string) => toWaNumber(plainDigits(s)) ?? plainDigits(s).replace(/\D/g, '');
  type Known = { ref: string | number; name: string; phone: string };
  const known = new Map<string, Known[]>();
  const add = (name: string, x: Known) => void (known.get(name)?.push(x) ?? known.set(name, [x]));
  for (const c of clients) add(nameKey(c.name), { ref: c.id, name: c.name, phone: phoneKey(c.phone) });
  const numbers = new Map<string, Set<string>>();
  for (const r of rows) if (phoneKey(r.clientPhone)) numbers.set(nameKey(r.clientName), (numbers.get(nameKey(r.clientName)) ?? new Set()).add(phoneKey(r.clientPhone)));

  const out: ClientLinks = { of: rows.map(() => undefined), fresh: [], phones: new Map(), separate: [], joined: [], unsure: [] };
  const separate = new Set<string>();
  const joined = new Set<string>();
  const link = (i: number) => {
    const { clientName: name, clientPhone, title } = rows[i];
    const k = nameKey(name);
    const phone = phoneKey(clientPhone);
    const list = known.get(k) ?? [];
    let hit = phone ? list.find((x) => x.phone === phone) : undefined;
    if (!hit && list.length === 1 && (!phone || (!list[0].phone && numbers.get(k)?.size === 1))) {
      hit = list[0];
      if (typeof hit.ref === 'string') {
        joined.add(hit.name);
        if (phone) out.phones.set(hit.ref, clientPhone);
      }
      hit.phone ||= phone;
    }
    if (!hit && !phone && list.length > 1) {
      out.unsure.push({ title, name });
      return;
    }
    if (!hit) {
      if (list.length) separate.add(list[0].name);
      hit = { ref: out.fresh.push({ name, phone: clientPhone }) - 1, name, phone };
      add(k, hit);
    }
    out.of[i] = hit.ref;
  };
  // Rows with a phone first: they show how many people share a name, whatever order the file is in.
  rows.forEach((r, i) => nameKey(r.clientName) && phoneKey(r.clientPhone) && link(i));
  rows.forEach((r, i) => nameKey(r.clientName) && !phoneKey(r.clientPhone) && link(i));
  out.separate = [...separate];
  out.joined = [...joined];
  return out;
}

export interface ImportSummary {
  cases: number;
  newClients: number;
  existingClients: number;
}

/**
 * Create the clients and cases of a plan, and move the next hearing of the cases in `updates`. One save for the whole
 * file: it is quick, and either all of it goes in or none. Fields are filled as addCase and addClient fill them.
 */
export function runImport(rows: PlannedRow[], updates: Pick<AlreadyHere, 'caseId' | 'date'>[] = []): ImportSummary {
  let summary: ImportSummary = { cases: 0, newClients: 0, existingClients: 0 };
  updateDb((db) => {
    const links = linkClients(rows, db.clients);
    const fresh: Client[] = links.fresh.map((c) => ({ id: uid('client'), name: c.name.trim(), phone: c.phone.trim(), city: '', cnicMasked: '', caseIds: [] }));
    db.clients.push(...fresh);
    const byId = new Map(db.clients.map((c) => [c.id, c]));
    for (const [id, phone] of links.phones) byId.get(id)!.phone = phone;

    /** The last file number given in each year of filing. */
    const last = new Map<number, string>();
    rows.forEach((p, i) => {
      const ref = links.of[i];
      const client = typeof ref === 'number' ? fresh[ref] : ref === undefined ? undefined : byId.get(ref);
      const filedOn = p.filedOn ?? todayKey();
      const year = Number(filedOn.slice(0, 4));
      const fileNo = nextFileNo(last.has(year) ? [{ fileNo: last.get(year) }] : db.cases, year);
      last.set(year, fileNo);
      const c: Case = {
        id: uid('case'),
        chamberId: db.chamber.id,
        caseNo: p.caseNo,
        title: p.title,
        category: p.category,
        courtId: p.courtId,
        judge: '',
        stage: 'Fresh',
        status: 'pending',
        filedOn,
        ...(p.filedOn ? {} : { filedOnUnknown: true }),
        nextHearing: p.nextHearing ? pktIso(p.nextHearing) : undefined,
        clientId: client?.id ?? '',
        assignedTo: [db.me.id],
        hearings: [],
        fileNo,
      };
      db.cases.push(c);
      client?.caseIds.push(c.id);
    });
    for (const u of updates) {
      const c = db.cases.find((x) => x.id === u.caseId);
      if (c && u.date) c.nextHearing = nextHearingIso(u.date, c.nextHearing);
    }
    summary = { cases: rows.length, newClients: fresh.length, existingClients: new Set(links.of.filter((r) => typeof r === 'string')).size };
  });
  return summary;
}
