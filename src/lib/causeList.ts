/**
 * Cause-list matcher: finds the chamber's cases in the text of a court's published cause list.
 *
 * Case numbers are written many ways ("W.P. 30112/2026", "WP No.30112 of 2026", "Writ Petition 30112-2026"),
 * so both sides are reduced to { type family, number, letter suffix, year } before comparing.
 * Party names give a weaker "possible" match for lines where the number is missing or mistyped.
 */
import { updateDb } from './store';
import { pktIso, pktDateKey } from './dates';
import type { Case, CauseListEntry } from '../types';

/**
 * Squashed (letters only, lowercase; digits dropped, so "U/S 22-A" is "usa") spellings of case-type prefixes →
 * the one family each means. Both the court's wording ("Criminal Bail Application", "G&W Case", "PPC") and the
 * shorthand lawyers type ("Cr. Bail", "B.A.", "G&W", "S.C.") are listed.
 */
const FAMILIES: [string, string[]][] = [
  ['wp', ['wp', 'writpetition', 'writpet', 'writpetn']],
  [
    'crlmisc',
    [
      'crlmisc', 'crlm', 'crlmiscellaneous', 'criminalmisc', 'criminalmiscellaneous', 'crlmiscapplication', 'crm', 'crmisc',
      'criminalmiscapplication', 'criminalmiscellaneousapplication', 'crmiscapplication', 'crmiscappl', 'crlmiscappl', 'crmiscapp',
      'crlmiscapp', 'crmisca', 'crlmisca', 'crma', 'crlma', 'crmq', 'crmta',
    ],
  ],
  ['cpla', ['cpla', 'civilpetitionforleavetoappeal', 'civilpetition', 'civpet', 'cpl']],
  ['const', ['constp', 'constpet', 'constpetition', 'constitutionpetition', 'constitutionalpetition']],
  ['crlappeal', ['crlappeal', 'crla', 'crlapp', 'criminalappeal', 'cra', 'crappeal']],
  [
    'crlrev',
    ['crlrev', 'crlrevision', 'criminalrevision', 'crlr', 'crr', 'crrev', 'crrevision', 'criminalrevisionapplication', 'crlrevisionapplication', 'crrevisionapplication'],
  ],
  ['civilrev', ['cr', 'civilrevision', 'civilrev', 'civrev']],
  ['suit', ['civilsuit', 'cs', 'suitreceivedfromhc', 'suitfordamages']],
  ['summarysuit', ['summarysuit', 'sumsuit', 'summsuit']],
  ['commercialsuit', ['commercialsuit', 'commsuit']],
  ['defamationsuit', ['defamationsuit']],
  ['familysuit', ['familysuit', 'fs', 'famsuit', 'familycase', 'famcase']],
  ['familyappeal', ['familyappeal', 'famappeal']],
  ['familyexecution', ['familyexecution', 'familyexec', 'famexecution', 'famexec', 'fex']],
  ['bankingsuit', ['bankingsuit', 'bs', 'banksuit']],
  ['rentpetition', ['rentpetition', 'rentpet', 'rp', 'rentcase', 'rent', 'rc', 'rentapplication', 'rentappl']],
  ['rentappeal', ['rentappeal', 'firstrentappeal', 'firstrentappealfra', 'fra']],
  ['rentexecution', ['rentexecution', 'rentexec', 'rentex']],
  [
    'guardianpetition',
    [
      'guardianpetition', 'guardianpet', 'gp', 'guardiancase', 'guardianapplication', 'gw', 'gandw', 'gnw', 'gwcase', 'gwapplication',
      'gwpetition', 'guardianwards', 'guardianandwards', 'guardianwardscase', 'guardianandwardscase', 'guardianwardsapplication',
      'guardianandwardsapplication', 'guardianwardspetition', 'guardianandwardspetition',
    ],
  ],
  ['guardianappeal', ['guardianappeal', 'gwappeal', 'guardianwardsappeal', 'guardianandwardsappeal']],
  ['ica', ['ica', 'intracourtappeal']],
  ['jm', ['jm', 'judicialmisc', 'judicialmiscellaneous']],
  ['ca', ['ca', 'civilappeal']],
  [
    'cm',
    ['cm', 'civilmisc', 'civilmiscellaneous', 'civilmiscapplication', 'civilmiscellaneousapplication', 'civmiscapplication', 'civilmiscappl', 'cmapplication', 'cmappl', 'civilmiscapplicationincase'],
  ],
  ['cmappeal', ['civilmiscappeal', 'civilmiscellaneousappeal', 'civmiscappeal', 'cmappeal', 'miscappeal']],
  ['rfa', ['rfa', 'regularfirstappeal']],
  ['rsa', ['rsa', 'regularsecondappeal']],
  ['fao', ['fao', 'firstappealfromorder']],
  // Bail is its own series in Karachi ("Criminal Bail Application") and Sindh High Court ("Cr. Bail Appl.").
  ['bail', ['bail', 'ba', 'crba', 'crlba', 'crbail', 'crlbail', 'criminalbail', 'bailapplication', 'bailappl', 'bailapp', 'bailpetition', 'bailapplicationincase']],
  ['bailcancel', ['cancellationofbail', 'cancellationofbailappl', 'cancellationofbailapplication', 'bailcancellation', 'bailcancellationapplication']],
  // Karachi sessions courts list sessions cases under the law charged ("PPC 123/2026"); see BROAD for "ppc".
  ['sessionscase', ['sessionscase', 'sessioncase', 'sesscase', 'sessionstrial', 'sessiontrial', 'sc']],
  ['criminalcase', ['criminalcase', 'crcase', 'crlcase']],
  ['specialcase', ['specialcase', 'splcase', 'specialcasenarcotics', 'splcasenarcotics', 'narcoticscase', 'cnscase', 'scn']],
  ['armscase', ['sindharmsact', 'armsact', 'armscase', 'saa']],
  [
    'crpet22a',
    [
      'criminalpetitionusa', 'crlpetitionusa', 'crpetitionusa', 'crlpetusa', 'crpetusa', 'crlpusa', 'crpusa', 'petitionusa', 'crpetitiona',
      'crlpetitiona', 'crpa', 'crlpa', 'apetition', 'criminalpetitionusab', 'crpetitionusab', 'crlpetitionusab', 'petitionusab',
    ],
  ],
  ['civiltransfer', ['civiltransferapplication', 'civiltransferappl', 'civiltransfer', 'cta']],
  ['civilexecution', ['civilexecution', 'civilexec', 'civilex']],
  ['summaryexecution', ['summaryexecution', 'summaryexec']],
  [
    'sma',
    ['sma', 'smareceivedfromhc', 'successionmiscapplication', 'successionmiscellaneousapplication', 'successionapplication', 'successionpetition', 'successioncase'],
  ],
  ['complaint', ['complaint', 'directcomplaint', 'privatecomplaint', 'crcomplaint', 'crlcomplaint', 'criminalcomplaint']],
  ['habeas', ['habeascorpus', 'habeascorpuspetition', 'hcp']],
  ['illegaldispossession', ['illegaldispossessionact', 'illegaldispossesionact', 'illegaldispossession', 'illegaldispossesion']],
];

/** Shorthand that could mean more than one family: it matches any of them (the specific wordings stay apart). */
const BROAD: [string, string[]][] = [
  // "C.P." is a civil petition (leave to appeal) in the Supreme Court and a constitutional petition in Sindh.
  ['cp', ['cpla', 'const']],
  // "Suit" alone may be a civil, summary, commercial or defamation suit; "Civil Suit" and "Summary Suit" stay apart.
  ['suit', ['suit', 'summarysuit', 'commercialsuit', 'defamationsuit']],
  // "C.M.A." is a civil miscellaneous application or appeal.
  ['cma', ['cm', 'cmappeal']],
  // A criminal petition in a Karachi district court is one under s. 22-A Cr.P.C.
  ...(['crlpet', 'crlpetition', 'criminalpetition', 'crlp', 'crpetition', 'crpet'].map((s) => [s, ['crlpet', 'crpet22a']]) as [string, string[]][]),
  // "PPC 123/2026" in a sessions court is a sessions case; before a magistrate, a criminal case.
  ['ppc', ['sessionscase', 'criminalcase']],
  ...(['execution', 'executionapplication', 'executionappl', 'executionpetition', 'exec', 'exe', 'ex', 'exapp', 'exappl', 'exapplication'].map((s) => [s, ['civilexecution', 'summaryexecution', 'familyexecution', 'rentexecution']]) as [string, string[]][]),
  ...(['transferapplication', 'transferappl', 'transferapp'].map((s) => [s, ['civiltransfer', 'crlmisc']]) as [string, string[]][]),
  // Peshawar files bail, bail-cancellation, quashment and transfer applications as criminal miscellaneous cases
  // ("Cr.M(BA)", "Cr.M(BCA)", "Cr.M/Q", "Cr.M(TA)"; "Crl. Misc. B.A." elsewhere).
  ...(['crmba', 'crlmba', 'crmiscba', 'crlmiscba', 'crmbba'].map((s) => [s, ['crlmisc', 'bail']]) as [string, string[]][]),
  ['crmbca', ['crlmisc', 'bailcancel']],
];

const ALIASES: [string, string[]][] = FAMILIES.flatMap(([family, spellings]) => spellings.map((s) => [s, [family]] as [string, string[]]))
  .concat(BROAD)
  .sort((a, b) => b[0].length - a[0].length);

/** Aliases this short must be whole words ("S.C.", "B.A.", "G&W"), so "Misc" is not read as "sc". */
const SHORT = 3;

export interface CaseNo {
  /** Main family, e.g. 'wp'; or the squashed prefix when the type is not recognised. */
  family: string;
  /** All families the prefix could mean (usually one). */
  families: string[];
  number: string;
  suffix?: string;
  year: string;
}

// "20185/2026", "20185 of 2026", or the short "20185/26" lawyers often type (accepted only after a known case type).
const NUM = /(\d{1,6})(?:\s*-\s*([a-z]{1,2})\b)?\s*(?:(?:\/|-|\bof\b)\s*((?:19|20)\d{2})\b|\/\s*(\d{2})\b(?![/\d-]))/gi;

/** "26" → "2026"; a year more than one ahead of this one is read as last century ("98" → "1998"). */
function fullYear(yy: string): string {
  const n = Number(yy);
  return String(n <= (new Date().getFullYear() % 100) + 1 ? 2000 + n : 1900 + n);
}

function squash(s: string): string {
  let t = s.toLowerCase().replace(/[^a-z]/g, '');
  while (t.endsWith('no')) t = t.slice(0, -2);
  return t;
}

function familiesOf(prefix: string): { families: string[]; raw: string } {
  const tail = prefix.slice(-60);
  const raw = squash(tail);
  // where each word starts in `raw`, so a short alias only matches whole words
  const starts = new Set<number>();
  let at = 0;
  for (const word of tail.toLowerCase().split(/[^a-z]+/)) {
    if (!word) continue;
    starts.add(at);
    at += word.length;
  }
  const hit = ALIASES.find(([alias]) => raw.endsWith(alias) && (alias.length > SHORT || starts.has(raw.length - alias.length)));
  return { families: hit ? hit[1] : [], raw };
}

function build(prefix: string, m: RegExpExecArray): CaseNo {
  const { families, raw } = familiesOf(prefix);
  const suffix = m[2]?.toUpperCase();
  // Lahore and Islamabad number bail petitions as criminal miscellaneous cases with a "B" ("Crl. Misc. 4521-B/2026").
  const all = suffix === 'B' && families.includes('crlmisc') && !families.includes('bail') ? [...families, 'bail'] : families;
  return {
    family: all[0] ?? raw,
    families: all.length ? all : [raw],
    number: String(Number(m[1])),
    suffix,
    year: m[3] ?? fullYear(m[4]),
  };
}

/** Every case number written on one line, each with the type prefix just before it. */
function findCaseNos(line: string): CaseNo[] {
  const out: CaseNo[] = [];
  let from = 0;
  NUM.lastIndex = 0;
  for (let m = NUM.exec(line); m; m = NUM.exec(line)) {
    const prefix = line.slice(from, m.index);
    if (m[4] && familiesOf(prefix).families.length === 0) continue;
    out.push(build(prefix, m));
    from = m.index + m[0].length;
  }
  return out;
}

export function parseCaseNo(s: string): CaseNo | null {
  return findCaseNos(s)[0] ?? null;
}

export function sameCaseNo(a: CaseNo | null, b: CaseNo | null): boolean {
  if (!a || !b) return false;
  if (a.number !== b.number || a.year !== b.year) return false;
  if (a.suffix && b.suffix && a.suffix !== b.suffix) return false;
  return a.families.some((f) => b.families.includes(f));
}

export interface CauseListHit {
  caseId: string;
  /** 'matched' = case number found; 'possible' = only the party name was found. */
  kind: 'matched' | 'possible';
  page: number;
  line: string;
  srNo?: number;
  courtRoom?: string;
  bench?: string;
}

const COURT_RE = /\bcourt\s*(?:room\s*)?(?:no\.?\s*)?[:#-]?\s*(\d{1,3}[a-z]?)\b/i;
const BENCH_RE = /^\s*(?:before|bench)\b\s*(?:no\.?)?\s*[:\-–]?\s*(.+)$/i;
const SR_RE = /\bsr\.?\s*(?:no\.?)?\s*[:#-]?\s*(\d{1,4})\b/i;
const LEAD_RE = /^\s*(\d{1,4})\s*[.)]\s+/;

function serial(line: string): number | undefined {
  const m = SR_RE.exec(line) ?? LEAD_RE.exec(line);
  return m ? Number(m[1]) : undefined;
}

const STOP = new Set([
  'the', 'state', 'and', 'others', 'other', 'etc', 'through', 'thr', 'versus', 'vs', 'mst', 'ltd', 'limited', 'pvt', 'private',
  'federation', 'pakistan', 'government', 'govt', 'province', 'punjab', 'sindh', 'balochistan', 'khyber', 'pakhtunkhwa', 'islamabad',
]);

function words(s: string): string[] {
  return s.toLowerCase().replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
}

/** Distinctive words of the first party in a title ("Zahid Traders v. Federation" → ['zahid','traders']). */
export function partyTokens(title: string): string[] {
  const first = title.replace(/\(.*?\)/g, ' ').split(/\s+(?:v\.?|vs\.?|versus)\s+/i)[0] ?? '';
  return words(first).filter((w) => w.length >= 3 && !STOP.has(w));
}

type CaseLike = Pick<Case, 'id' | 'caseNo' | 'title'>;

/**
 * Find each case in the cause list. `text` is one string per page (or one string with "\f" page breaks).
 * Returns at most one hit per case, a number match preferred over a name match.
 */
export function matchCauseList(text: string | string[], cases: CaseLike[]): CauseListHit[] {
  const pages = typeof text === 'string' ? text.split('\f') : text;
  const wanted = cases.map((c) => ({ c, no: parseCaseNo(c.caseNo), tokens: partyTokens(c.title) }));
  const strong = new Map<string, CauseListHit>();
  const possible = new Map<string, CauseListHit>();
  const lines: { page: number; line: string; courtRoom?: string; bench?: string; nos: CaseNo[] }[] = [];

  let courtRoom: string | undefined;
  let bench: string | undefined;
  pages.forEach((p, i) => {
    for (const raw of p.split(/\r?\n/)) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (!line) continue;
      const nos = findCaseNos(line);
      const court = COURT_RE.exec(line);
      if (court && nos.length === 0) {
        courtRoom = court[1].toUpperCase();
        bench = undefined;
      }
      const b = BENCH_RE.exec(line);
      if (b && nos.length === 0) bench = b[1].trim();
      lines.push({ page: i + 1, line, courtRoom, bench, nos });
    }
  });

  const strongLines = new Set<number>();
  lines.forEach((l, idx) => {
    for (const w of wanted) {
      if (strong.has(w.c.id) || !w.no) continue;
      if (l.nos.some((n) => sameCaseNo(n, w.no))) {
        strong.set(w.c.id, { caseId: w.c.id, kind: 'matched', page: l.page, line: l.line, srNo: serial(l.line), courtRoom: l.courtRoom, bench: l.bench });
        strongLines.add(idx);
      }
    }
  });

  lines.forEach((l, idx) => {
    if (strongLines.has(idx)) return;
    const lw = new Set(words(l.line));
    for (const w of wanted) {
      if (strong.has(w.c.id) || possible.has(w.c.id) || w.tokens.length === 0) continue;
      if (w.tokens.every((t) => lw.has(t))) {
        possible.set(w.c.id, { caseId: w.c.id, kind: 'possible', page: l.page, line: l.line, srNo: serial(l.line), courtRoom: l.courtRoom, bench: l.bench });
      }
    }
  });

  return [...strong.values(), ...possible.values()];
}

/** One row of a cause list the court publishes as data (see scripts/causelists): fields are already split out. */
export interface ListEntry {
  bench?: string;
  courtRoom?: string;
  srNo?: number;
  caseNo: string;
  title?: string;
  stage?: string;
}

/** The entry written as one line (case number and parties), for showing where a case was found. */
export function entryLine(e: ListEntry): string {
  return [e.caseNo, e.title ?? ''].filter(Boolean).join(' ');
}

/**
 * Like matchCauseList, for a list already split into entries: a case number match is 'matched',
 * a case whose first party's distinctive words all appear in an entry's title is 'possible'.
 */
export function matchEntries(entries: ListEntry[], cases: CaseLike[]): CauseListHit[] {
  const rows = entries.map((e) => ({ e, no: parseCaseNo(e.caseNo), words: new Set(words(e.title ?? '')) }));
  const hits: CauseListHit[] = [];
  const hitOf = (c: CaseLike, kind: CauseListHit['kind'], e: ListEntry): CauseListHit => ({
    caseId: c.id,
    kind,
    page: 0,
    line: entryLine(e),
    srNo: e.srNo,
    courtRoom: e.courtRoom,
    bench: e.bench,
  });
  for (const c of cases) {
    const no = parseCaseNo(c.caseNo);
    const strong = no ? rows.find((r) => sameCaseNo(r.no, no)) : undefined;
    if (strong) {
      hits.push(hitOf(c, 'matched', strong.e));
      continue;
    }
    const tokens = partyTokens(c.title);
    const weak = tokens.length ? rows.find((r) => tokens.every((t) => r.words.has(t))) : undefined;
    if (weak) hits.push(hitOf(c, 'possible', weak.e));
  }
  return [...hits.filter((h) => h.kind === 'matched'), ...hits.filter((h) => h.kind === 'possible')];
}

/**
 * Save hits as cause-list entries for `dayKey` (replacing any entry for the same case and day), and move each
 * case's next hearing to that day if it was not already fixed for it, so it appears in that day's list.
 */
export function saveCauseListHits(dayKey: string, hits: CauseListHit[]): number {
  let saved = 0;
  updateDb((db) => {
    for (const h of hits) {
      const c = db.cases.find((x) => x.id === h.caseId);
      if (!c) continue;
      const entry: CauseListEntry = {
        date: dayKey,
        courtId: c.courtId,
        bench: h.bench ?? '',
        courtRoom: h.courtRoom ?? '',
        srNo: h.srNo ?? 0,
        caseId: c.id,
      };
      db.causeList = db.causeList.filter((e) => !(e.caseId === c.id && e.date === dayKey));
      db.causeList.push(entry);
      if (!c.nextHearing || pktDateKey(c.nextHearing) !== dayKey) c.nextHearing = pktIso(dayKey, '09:00');
      saved++;
    }
  });
  return saved;
}
