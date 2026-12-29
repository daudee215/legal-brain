/**
 * Cause-list matcher: finds the chamber's cases in the text of a court's published cause list.
 *
 * Case numbers are written many ways ("W.P. 30112/2026", "WP No.30112 of 2026", "Writ Petition 30112-2026"),
 * so both sides are reduced to { type family, number, letter suffix, year } before comparing.
 * Party names give a weaker "possible" match for lines where the number is missing or mistyped. In district courts
 * the same number belongs to several cases (each courtroom has its own series), so there the parties must agree too;
 * otherwise the line is only "possible" and the lawyer is asked.
 */
import { courts } from '../data/courts';
import { splitTitle } from './conflicts';
import { reopenForDate } from './nextHearing';
import { updateDb } from './store';
import { pktIso, pktDateKey } from './dates';
import type { Case, CauseListEntry, Court } from '../types';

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
  ['crlpla', ['crlpla', 'crpla', 'crlpetitionforleavetoappeal', 'criminalpetitionforleavetoappeal']],
  ['jailpetition', ['jailpetition', 'jailpet', 'jp']],
  ['civilreview', ['civilreviewpetition', 'civilreview']],
  ['crlreview', ['crlrp', 'crrp', 'crlreviewpetition', 'crreviewpetition', 'criminalreviewpetition', 'crlreview', 'criminalreview']],
  ['crlorg', ['crlorg', 'crlorig', 'crloriginal', 'criminaloriginal', 'criminaloriginalpetition', 'crlop']],
  ['contempt', ['contempt', 'contemptofcourt', 'contemptpetition', 'contemptapplication', 'coc']],
  ['itr', ['itr', 'incometaxreference']],
  ['str', ['str', 'salestaxreference']],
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
  // A criminal petition is one for leave to appeal in the Supreme Court ("Crl.P.L.A."), and one under s. 22-A Cr.P.C.
  // in a Karachi district court.
  ...(['crlpet', 'crlpetition', 'criminalpetition', 'crlp', 'crpetition', 'crpet'].map((s) => [s, ['crlpet', 'crpet22a', 'crlpla']]) as [string, string[]][]),
  // "C.R.P." is a civil review petition, or a civil revision petition.
  ['crp', ['civilreview', 'civilrev']],
  ['reviewpetition', ['civilreview', 'crlreview']],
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
/** "Cr.P." has the letters of "C.R.P." but is a criminal petition. */
const CR_P = /\bcr(?:\.\s*|\s+)p\.?\s*(?:no\.?\s*)?$/i;

/** Urdu (۰-۹) and Arabic (٠-٩) digits as 0-9, so a number typed on an Urdu keyboard is read like any other. */
export function plainDigits(s: string): string {
  return s.replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) & 0xf));
}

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
  const found = lookUp(prefix.slice(-60));
  if (found.families.length) return found;
  // "Criminal Original (Writ)", "I.C.A (Civil)": the bracket is only a note. Tried last, because in Peshawar's
  // "Cr.M(BA)" and "Cr.M(BCA)" the bracket is the type.
  return { ...found, families: lookUp(prefix.replace(/\([^()]*\)/g, ' ').slice(-60)).families };
}

function lookUp(tail: string): { families: string[]; raw: string } {
  const raw = squash(tail);
  // where each word starts in `raw`, so a short alias only matches whole words
  const starts = new Set<number>();
  let at = 0;
  for (const word of tail.toLowerCase().split(/[^a-z]+/)) {
    if (!word) continue;
    starts.add(at);
    at += word.length;
  }
  const hit = CR_P.test(tail)
    ? ALIASES.find(([alias]) => alias === 'crlp')
    : ALIASES.find(([alias]) => raw.endsWith(alias) && (alias.length > SHORT || starts.has(raw.length - alias.length)));
  return { families: hit ? hit[1] : [], raw };
}

/**
 * Sindh High Court numbers its two-judge and one-judge cases apart and writes which before the number: "C.P. No. D-123/2026",
 * "Cr. Bail Appl. No. S-123/2026". The letter is kept like one after the number, so D-123 is never S-123. "C.S-123" is a suit.
 */
function takeSeries(prefix: string): { prefix: string; series?: string } {
  const [mark, series] = /[\s.(-]([ds])\s*-\s*$/i.exec(prefix) ?? [];
  const rest = mark ? prefix.slice(0, 1 - mark.length) : prefix;
  return mark && !familiesOf(prefix).families.length && familiesOf(rest).families.length ? { prefix: rest, series } : { prefix };
}

function build(prefix: string, m: RegExpExecArray, series?: string): CaseNo {
  const { families, raw } = familiesOf(prefix);
  const suffix = (m[2] ?? series)?.toUpperCase();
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
function findCaseNos(text: string): CaseNo[] {
  const line = plainDigits(text);
  const out: CaseNo[] = [];
  let from = 0;
  NUM.lastIndex = 0;
  for (let m = NUM.exec(line); m; m = NUM.exec(line)) {
    const { prefix, series } = takeSeries(line.slice(from, m.index));
    if (m[4] && familiesOf(prefix).families.length === 0) continue;
    out.push(build(prefix, m, series));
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

/** An application the court lists without printing all of which case it is in. */
interface Application {
  /** The case. When its year is not printed, the year here is the application's: the case is of that year or before. */
  no: CaseNo;
  noYear: boolean;
  /** The kind of case is not printed. */
  noKind: boolean;
}

/**
 * "C.M. 1 in Writ Petition 51523 (C.M. filed 2026)" and "C.M. 2 in case 22036/2016": Lahore leaves out the year or the
 * kind of the case when only an application in it is listed (see scripts/causelists/adapters/pakistan-only.mjs).
 */
function applicationIn(caseNo: string): Application | undefined {
  const [, main, filed] = /^C\.M\. \S+ in (.+?)(?: \(C\.M\. filed (\d{4})\))?$/i.exec(caseNo) ?? [];
  const no = main ? parseCaseNo(filed ? `${main}/${filed}` : main) : null;
  const noKind = no?.family === 'case';
  return no && (filed || noKind) ? { no, noYear: !!filed, noKind } : undefined;
}

/** Could the application be in the case with number `no`, going by what the court printed? */
function couldBeIn(no: CaseNo, app: Application): boolean {
  const printed = { ...app.no, year: app.noYear ? no.year : app.no.year, families: app.noKind ? no.families : app.no.families };
  return sameCaseNo(printed, no) && no.year <= app.no.year;
}

export interface CauseListHit {
  caseId: string;
  /** 'matched' = case number found; 'possible' = only the party name was found, or see `sameNo` and `application`. */
  kind: 'matched' | 'possible';
  /** A 'possible' hit with the case's own number, but other parties beside it or several cases sharing it. */
  sameNo?: boolean;
  /** A 'possible' hit on an application in a case with this number, whose year, kind or parties do not settle it. */
  application?: boolean;
  /** Day heading the line stands under, when the list prints one (text lists only). */
  day?: string;
  /** When the court's list was fetched (automatic lists only): an older list never overwrites a newer one. */
  fetchedAt?: string;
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
  const first = splitTitle(title.replace(/\(.*?\)/g, ' '))[0] ?? '';
  return words(first).filter((w) => w.length >= 3 && !STOP.has(w));
}

type CaseLike = Pick<Case, 'id' | 'caseNo' | 'title'> & Partial<Pick<Case, 'courtId' | 'judge'>>;

/* ------------------------------ whose case is it, when the number is not enough ------------------------------ */

/** Words in a title or list line that say nothing about who the parties are. */
const NOT_NAMES = new Set(
  (
    'son daughter wife widow another anr ors deceased legal heirs lrs minor accused petitioner petitioners respondent respondents applicant appellant ' +
    'plaintiff defendant complainant sho police station officer court bench case cases list writ petition civil criminal crl appeal misc miscellaneous ' +
    'application suit revision review execution bail family rent guardian wards sessions special income sales tax reference intra arguments notice ' +
    'fresh regular hearing order orders evidence motion admission ppc act cpla leave const constitution constitutional summary commercial succession ' +
    'habeas corpus contempt transfer cancellation appl first second'
  ).split(' '),
);
/** Names so many people or firms share that one of them alone does not show it is the same party. */
const COMMON_NAMES = new Set(
  (
    'muhammad mohammad mohammed muhammed mohd muhd ahmad ahmed ali khan hussain hussein husain hassan hasan shah syed sayed bibi begum malik abdul ' +
    'ullah akhtar iqbal mehmood mahmood rehman rahman ' +
    'traders trading enterprise enterprises company corporation industries mills textile textiles brothers sons foods international engineering ' +
    'construction builders associates services steel oil gas petroleum cement sugar insurance bank society housing pak'
  ).split(' '),
);
/** A party with one of these words is an office or a public body, met in so many cases that it never shows whose case it is. */
const BODIES = new Set(
  (
    'state govt government federation province commissioner secretary ministry minister department dept authority board commission tribunal director ' +
    'directorate inspector superintendent registrar collector judge magistrate controller chairman administrator committee council university bank ' +
    'electric police sho dpo rpo cpo ccpo igp wapda lesco mepco fesco gepco iesco pesco hesco sepco qesco nepra ogra sngpl ssgc nadra nab fia anf fbr ' +
    'cir ltu rto atir lda cda rda mda fda gda kda kmc dha'
  ).split(' '),
);
/** Words of a judge's office: "Additional Sessions Judge" alone names no one, "Additional Sessions Judge-IV" does. */
const OFFICE = new Set(
  (
    'judge justice additional addl district sessions session civil senior family judicial magistrate chief single division bench rent controller guardian ' +
    'banking south east west central malir'
  ).split(' '),
);
const HONORIFIC = new Set(['hon', 'honourable', 'honorable', 'mr', 'mrs', 'ms', 'the', 'of', 'and', 'court', 'karachi']);

const sidesOf = (title: string) => splitTitle(title).map(words);
/** The telling words of each party: "The State v. Kashif Mehmood son of Rafiq" → [['kashif', 'mehmood', 'rafiq']]. */
const telling = (sides: string[][]) => sides.map((p) => p.filter((w) => w.length >= 3 && !STOP.has(w) && !NOT_NAMES.has(w))).filter((p) => p.length);

function agrees(party: string[], all: Set<string>): boolean {
  const rare = party.filter((w) => !COMMON_NAMES.has(w));
  return rare.length ? rare.some((w) => all.has(w)) : party.length > 1 && party.every((w) => all.has(w));
}

/** A case and a list line, reduced to what can be compared. */
interface Who {
  parties: string[][];
  /** The parties that are not an office or a public body. */
  people: string[][];
  names: Set<string>;
  judge?: string;
}
const who = (title: string, judge?: string): Who => {
  const sides = sidesOf(title);
  const parties = telling(sides);
  return { parties, people: telling(sides.filter((p) => !p.some((w) => BODIES.has(w)))), names: new Set(parties.flat()), judge };
};

function sameJudge(judge = '', bench = ''): boolean {
  const w = words(judge).filter((x) => !HONORIFIC.has(x));
  const b = new Set(words(bench));
  return w.some((x) => !OFFICE.has(x)) && w.every((x) => b.has(x));
}

/** 2 and more: the parties agree (higher when both do, or the judge does too). 1: no names to compare, but the same judge. */
function fit(c: Who, row: Who): number {
  const judge = sameJudge(c.judge, row.judge) ? 1 : 0;
  // "Ali v. Secretary Education" and "Zafar v. Secretary Education" are two cases: only people and firms are compared,
  // unless there are none; then every party must agree.
  const mine = c.people.length ? c.people : c.parties;
  const agreed = mine.filter((p) => agrees(p, row.names)).length;
  if (agreed && (c.people.length || agreed === mine.length)) return agreed * 2 + judge;
  return c.parties.length && row.parties.length ? 0 : judge;
}

/** Two lines about one case (listed twice, or with an application in it): every party of each is on the other. */
function sameParties(a: Who, b: Who): boolean {
  const on = (x: Who, y: Who) => x.parties.every((p) => p.every((w) => y.names.has(w)) || agrees(p, y.names));
  return on(a, b) && on(b, a);
}

/** Courts with one number series for the whole court. District courtrooms (and courts not known) reuse numbers. */
const ONE_SERIES = new Set(courts.filter((c) => c.level === 'SC' || c.level === 'FCC' || c.level === 'HC').map((c) => c.id));
/** Of those, the ones whose seats or registries each have their own series, but share one list. */
const SEATS = new Set(['lhc', 'sc', 'shc']);

/**
 * Where a list came from, which decides how far a case number alone is trusted:
 * 'court' = published by the case's own court; 'upload' = brought in by the lawyer for a court she named;
 * 'unknown' = brought in without naming the court.
 */
export type ListFrom = 'court' | 'upload' | 'unknown';

/** Of the lines carrying a case's number, the ones about that case, and whether that is certain. */
function pick<R extends { who: Who }>(c: CaseLike, rows: R[], from: ListFrom): { sure: boolean; rows: R[] } {
  const me = who(c.title.replace(/\(.*?\)/g, ' '), c.judge);
  const scored = rows.map((r) => ({ r, n: fit(me, r.who) }));
  const best = Math.max(...scored.map((x) => x.n));
  const top = scored.filter((x) => x.n === best).map((x) => x.r);
  const oneCase = top.every((r) => sameParties(r.who, top[0].who));
  if (best > 0) return { sure: oneCase, rows: top };
  // Lawyers and courts spell names differently, so in a court with one series the number still decides.
  const numberDecides = from === 'unknown' ? false : !c.courtId || ONE_SERIES.has(c.courtId);
  // Not when the line names other people and the list came from the lawyer, or covers several seats.
  const otherNames = me.parties.length > 0 && top[0].who.parties.length > 0;
  return { sure: oneCase && numberDecides && !(otherNames && (from === 'upload' || SEATS.has(c.courtId ?? ''))), rows: top };
}

/** Both titles name parties, and none of the first's is in the second. */
export function otherParties(a: string, b: string): boolean {
  const x = who(a);
  const y = who(b);
  return x.parties.length > 0 && y.parties.length > 0 && fit(x, y) === 0;
}

/* ------------------------------ which day a list is for ------------------------------ */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATES: [RegExp, (m: string[]) => [string, string, string]][] = [
  [/(20\d{2})-(\d{2})-(\d{2})(?!\d)/g, ([y, m, d]) => [y, m, d]],
  [/(\d{1,2})\s*([./-])\s*(\d{1,2})\s*\2\s*(20\d{2})(?!\d)/g, ([d, , m, y]) => [y, m, d]],
  [new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?[\\s,.-]*(?:(?:day\\s+)?of\\s+)?${MONTH}[\\s,.-]*(20\\d{2}|\\d{2})(?!\\d)`, 'gi'), ([d, m, y]) => [y, m, d]],
  [new RegExp(`${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d{2})(?!\\d)`, 'gi'), ([m, d, y]) => [y, m, d]],
];

/** The dates written on a line (day first, as in Pakistan), and the line without them. */
function takeDates(line: string): { days: string[]; rest: string } {
  const days: string[] = [];
  let rest = line;
  for (const [re, order] of DATES) {
    rest = rest.replace(re, (whole: string, ...args: unknown[]) => {
      const [y, m, d] = order(args.filter((a) => typeof a === 'string').slice(0, -1) as string[]);
      const month = /^\d/.test(m) ? Number(m) : MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1;
      const t = new Date(Date.UTC(Number(y) % 100 + 2000, month - 1, Number(d)));
      if (t.getUTCMonth() !== month - 1 || t.getUTCDate() !== Number(d)) return whole;
      days.push(t.toISOString().slice(0, 10));
      return ' ';
    });
  }
  return { days, rest };
}

const LIST_DAY = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|cause\s*list|daily\s*list|list\s*(?:date|for|of)|hearing|^\W*(?:for|dated?)\W*$|^\W*dated?\s*:/i;
const OTHER_DAY = /print|generat|issu|upload|updat|fetch|filed|filing|institut|\bfir\b|order|decid|adjourn|next|previous|last|\bweek\b|commenc/i;
/** "from 21-12-2026", "21 to 24-12-2026": several days, of which only one is written out. */
const RANGE = /\bfrom\s+(?:\w+,?\s+)?\d|\d\s*(?:to|till|until|and|&)\s*\d{1,2}\s*[./-]\s*\w+\s*[./-]\s*20\d{2}/i;
/** "22/12/2026, 18:45 Cause List": the time a browser prints at the top of every page. */
const PRINTED = /^\W*\d{1,2}[./-]\d{1,2}[./-](?:20)?\d{2},\s*\d{1,2}:\d{2}/;

/** The day a heading line gives ("CAUSE LIST FOR MONDAY 23-11-2026"); nothing for case lines, ranges, print dates and days before `since`. */
function headingDay(line: string, since = ''): string | undefined {
  const { days, rest } = takeDates(plainDigits(line));
  if (new Set(days).size !== 1 || PRINTED.test(line) || RANGE.test(line) || days[0] < since || OTHER_DAY.test(rest) || findCaseNos(rest).length) return undefined;
  return !/\p{L}/u.test(rest) || LIST_DAY.test(rest) ? days[0] : undefined;
}

const pagesOf = (text: string | string[]) => (typeof text === 'string' ? text.split('\f') : text);

/**
 * Every day the headings of a list give, in order. Empty when the list does not say: then the lawyer must. An older
 * date than `since` is not the day of a list (the date a case was filed, for example).
 */
export function listDays(text: string | string[], since?: string): string[] {
  const days = pagesOf(text).flatMap((p) => p.split(/\r?\n/).map((l) => headingDay(l, since)));
  return [...new Set(days.filter((d): d is string => !!d))].sort();
}

/** The court named at the top of a list, if it is one of `among` (the longest name wins: a bench is named after its court). */
export function courtOfList(text: string | string[], among: Pick<Court, 'id' | 'name'>[]): string | undefined {
  const plain = (s: string) => ` ${words(s).join(' ')} `;
  const top = plain((pagesOf(text)[0] ?? '').split(/\r?\n/).slice(0, 15).join(' '));
  return among.filter((c) => top.includes(plain(c.name))).sort((a, b) => b.name.length - a.name.length)[0]?.id;
}

/* ------------------------------ matching ------------------------------ */

/**
 * Find each case in the cause list. `text` is one string per page (or one string with "\f" page breaks).
 * Returns at most one hit per case, a number match preferred over a name match. In a list of several days, the line
 * under `day` is preferred (`since`: see listDays).
 */
export function matchCauseList(
  text: string | string[],
  cases: CaseLike[],
  { from = 'court', day: wantedDay, since }: { from?: ListFrom; day?: string; since?: string } = {},
): CauseListHit[] {
  const pages = pagesOf(text);
  const wanted = cases.map((c) => ({ c, no: parseCaseNo(c.caseNo), tokens: partyTokens(c.title) }));
  const strong = new Map<string, { idx: number; hit: CauseListHit }>();
  const possible = new Map<string, CauseListHit>();
  const lines: { page: number; line: string; courtRoom?: string; bench?: string; day?: string; heading: boolean; nos: CaseNo[] }[] = [];

  let courtRoom: string | undefined;
  let bench: string | undefined;
  let day: string | undefined;
  pages.forEach((p, i) => {
    for (const raw of p.split(/\r?\n/)) {
      const line = raw.replace(/\s+/g, ' ').trim();
      if (!line) continue;
      const headed = headingDay(line, since);
      // The date in a heading ("COURT NO. 5 MONDAY 28-12-2026") is not a case number.
      const nos = headed ? [] : findCaseNos(line);
      const court = COURT_RE.exec(headed ? takeDates(plainDigits(line)).rest : line);
      if (court && nos.length === 0) {
        courtRoom = court[1].toUpperCase();
        bench = undefined;
      }
      const b = BENCH_RE.exec(line);
      if (b && nos.length === 0) bench = b[1].trim();
      day = headed ?? day;
      lines.push({ page: i + 1, line, courtRoom, bench, day, heading: !!headed, nos });
    }
  });

  type Line = (typeof lines)[number];
  const hitOf = (c: CaseLike, kind: CauseListHit['kind'], l: Line): CauseListHit => ({
    caseId: c.id,
    kind,
    page: l.page,
    line: l.line,
    srNo: serial(l.line),
    courtRoom: l.courtRoom,
    bench: l.bench,
    day: l.day,
  });
  /** The parties beside a case number; when a PDF prints them on the next line, from there. */
  const partiesAt = (idx: number): Who => {
    const l = lines[idx];
    const own = who(l.line.replace(NUM, ' '), l.bench);
    const next = lines[idx + 1];
    if (own.parties.length || !next || next.heading || next.nos.length || COURT_RE.test(next.line) || BENCH_RE.test(next.line)) return own;
    return who(next.line, l.bench);
  };

  const numbered = lines.flatMap((l, idx) => (l.nos.length ? [{ l, idx }] : []));
  const strongLines = new Set<number>();
  for (const w of wanted) {
    if (!w.no) continue;
    const all = numbered.filter(({ l }) => l.nos.some((n) => sameCaseNo(n, w.no)));
    const onDay = wantedDay ? all.filter(({ l }) => l.day === wantedDay) : [];
    const rows = (onDay.length ? onDay : all).map(({ l, idx }) => ({ l, idx, who: partiesAt(idx) }));
    if (!rows.length) continue;
    const found = pick(w.c, rows, from);
    const { l, idx } = found.rows[0];
    strong.set(w.c.id, { idx, hit: found.sure ? hitOf(w.c, 'matched', l) : { ...hitOf(w.c, 'possible', l), sameNo: true } });
    for (const r of found.rows) strongLines.add(r.idx);
  }

  const dayFirst = (l: Line) => (wantedDay && l.day === wantedDay ? 0 : 1);
  const order = lines.map((l, idx) => ({ l, idx })).sort((a, b) => dayFirst(a.l) - dayFirst(b.l));
  order.forEach(({ l, idx }) => {
    if (strongLines.has(idx)) return;
    const lw = new Set(words(l.line));
    for (const w of wanted) {
      if (strong.has(w.c.id) || possible.has(w.c.id) || w.tokens.length === 0) continue;
      if (w.tokens.every((t) => lw.has(t))) {
        possible.set(w.c.id, hitOf(w.c, 'possible', l));
      }
    }
  });

  return [...[...strong.values()].sort((a, b) => a.idx - b.idx).map((x) => x.hit), ...possible.values()];
}

/** One row of a cause list the court publishes as data (see scripts/causelists): fields are already split out. */
export interface ListEntry {
  bench?: string;
  courtRoom?: string;
  srNo?: number;
  caseNo: string;
  title?: string;
  stage?: string;
  /** Set on a row kept from an earlier fetch, when its part of the court could not be read again. */
  fetchedAt?: string;
}

/** The entry written as one line (case number and parties), for showing where a case was found. */
export function entryLine(e: ListEntry): string {
  return [e.caseNo, e.title ?? ''].filter(Boolean).join(' ');
}

const rowsOf = (entries: ListEntry[]) =>
  entries.map((e) => ({ e, no: parseCaseNo(e.caseNo), app: applicationIn(e.caseNo), words: new Set(words(e.title ?? '')), who: who(e.title ?? '', e.bench) }));
type Row = ReturnType<typeof rowsOf>[number];

function numberedRows(c: CaseLike, rows: Row[]): { sure: boolean; rows: Row[]; application?: boolean } | null {
  const no = parseCaseNo(c.caseNo);
  if (!no) return null;
  const same = rows.filter((r) => sameCaseNo(r.no, no));
  if (same.length) return pick(c, same, 'court');
  // Numbers start again every year, so without the year (or the kind) the number is not enough: a party must agree too.
  const listed = rows.filter((r) => r.app && couldBeIn(no, r.app));
  if (!listed.length) return null;
  const me = who(c.title.replace(/\(.*?\)/g, ' '), c.judge);
  const hers = listed.filter((r) => fit(me, r.who) > 1);
  const sure = hers.length > 0 && hers.every((r) => !r.app?.noKind && sameParties(r.who, hers[0].who));
  return { sure, rows: hers.length ? hers : listed, application: true };
}

/** The entries that are certainly the given cases (all of one court), for marking them in the full list. */
export function ownRows(entries: ListEntry[], cases: CaseLike[]): Set<ListEntry> {
  const rows = rowsOf(entries);
  return new Set(cases.map((c) => numberedRows(c, rows)).flatMap((f) => (f?.sure ? f.rows.map((r) => r.e) : [])));
}

/**
 * Like matchCauseList, for a list already split into entries: a case number match is 'matched',
 * a case whose first party's distinctive words all appear in an entry's title is 'possible'.
 */
export function matchEntries(entries: ListEntry[], cases: CaseLike[]): CauseListHit[] {
  const rows = rowsOf(entries);
  const hits: CauseListHit[] = [];
  const hitOf = (c: CaseLike, kind: CauseListHit['kind'], e: ListEntry): CauseListHit => ({
    caseId: c.id,
    kind,
    page: 0,
    line: entryLine(e),
    srNo: e.srNo,
    courtRoom: e.courtRoom,
    bench: e.bench,
    ...(e.fetchedAt ? { fetchedAt: e.fetchedAt } : {}),
  });
  for (const c of cases) {
    const found = numberedRows(c, rows);
    if (found) {
      const { e } = found.rows[0];
      hits.push(found.sure ? hitOf(c, 'matched', e) : { ...hitOf(c, 'possible', e), ...(found.application ? { application: true } : { sameNo: true }) });
      continue;
    }
    const tokens = partyTokens(c.title);
    const weak = tokens.length ? rows.find((r) => tokens.every((t) => r.words.has(t))) : undefined;
    if (weak) hits.push(hitOf(c, 'possible', weak.e));
  }
  return [...hits.filter((h) => h.kind === 'matched'), ...hits.filter((h) => h.kind === 'possible')];
}

/** An entry from an automatic list also remembers when that list was fetched. */
export type SavedEntry = CauseListEntry & { fetchedAt?: string };

/**
 * The next date in the diary that putting a case on the list for `dayKey` would replace, if any. A day whose hearing
 * is already recorded never becomes the next date again.
 */
export function replacedDate(c: Pick<Case, 'nextHearing' | 'hearings'>, dayKey: string): string | undefined {
  if (!movesTo(c, dayKey)) return undefined;
  return c.nextHearing ? pktDateKey(c.nextHearing) : undefined;
}

function movesTo(c: Pick<Case, 'nextHearing' | 'hearings'>, dayKey: string): boolean {
  if (c.hearings.some((h) => pktDateKey(h.date) === dayKey)) return false;
  return !c.nextHearing || pktDateKey(c.nextHearing) !== dayKey;
}

/**
 * Save hits as cause-list entries for `dayKey` (replacing any entry for the same case and day), and move each
 * case's next hearing to that day if it was not already fixed for it, so it appears in that day's list (a closed case is
 * open again, as in setNextHearing).
 * `only`: 'place' saves the entry and leaves the date (automatic lists); 'date' moves the date and saves no entry
 * (someone who may record dates but not edit cases). Returns how many cases were saved.
 */
export function saveCauseListHits(dayKey: string, hits: CauseListHit[], only?: 'place' | 'date'): number {
  let saved = 0;
  updateDb((db) => {
    for (const h of hits) {
      const c = db.cases.find((x) => x.id === h.caseId);
      if (!c) continue;
      const moves = only !== 'place' && movesTo(c, dayKey);
      if (only !== 'date') {
        const entry: SavedEntry = {
          date: dayKey,
          courtId: c.courtId,
          bench: h.bench ?? '',
          courtRoom: h.courtRoom ?? '',
          srNo: h.srNo ?? 0,
          caseId: c.id,
          ...(h.fetchedAt ? { fetchedAt: h.fetchedAt } : {}),
        };
        db.causeList = db.causeList.filter((e) => !(e.caseId === c.id && e.date === dayKey));
        db.causeList.push(entry);
      }
      if (moves) {
        const was = c.nextHearing;
        c.nextHearing = pktIso(dayKey, '09:00');
        reopenForDate(c, was);
      }
      if (moves || only !== 'date') saved++;
    }
  });
  return saved;
}
