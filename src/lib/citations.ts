/**
 * Recognise Pakistani law-report and neutral citations in judgment text and write them one way.
 *
 *   "P L D 2015 S.C. 354", "PLD 2015 Supreme Court 354", "2015 PLD SC 354"  → "PLD 2015 SC 354"
 *   "2014 S C M R 1630"                                                    → "2014 SCMR 1630"
 *   "2019 P.Cr.L.J. 12", "2019 PCr.LJ 12"                                  → "2019 PCrLJ 12"
 *   "2020 PLC (CS) 5"                                                       → "2020 PLC (C.S.) 5"
 *   "PLD 1966 (W.P.) Lahore 16", "PLD 2016 [Lahore] 73"                     → "PLD 1966 Lah 16", "PLD 2016 Lah 73"
 *   "2017 SCMR-1662", "2007 PLC(CS) SC 140"                                 → "2017 SCMR 1662", "2007 PLC (C.S.) 140"
 *   "2025 SHC KHI 266", "2023 SCP 123", "2024 LHC 1234"                    → unchanged (neutral citations)
 *
 * Self-contained (no imports) so the build script (scripts/build-precedents.mjs) can load it directly.
 * Only the citation itself is a fact we keep; nothing from any law report is copied.
 */

export interface FoundCitation {
  /** normalised citation, e.g. "PLD 2015 SC 354" */
  cite: string;
  /** offsets of the matched text */
  start: number;
  end: number;
}

/** "SCMR" → a pattern that also accepts "S.C.M.R." and "S C M R". */
const spaced = (word: string) =>
  word
    .split('')
    .map((ch) => `${ch}\\.?`)
    .join('\\s?');

const YEAR = '((?:19|20)\\d{2})';
// a page number that is not part of a longer number, a date or a "534/2026" case number
const PAGE = '(\\d{1,5})(?![\\d/]|\\.\\d|-\\d)';
const BEFORE = '(?<![\\w/.\\-])';

/** Year-first reports: "2014 SCMR 1630". Order matters: the longer form is tried first. */
const JOURNALS: [string, string][] = [
  ['SCMR', spaced('SCMR')],
  ['PLC (C.S.)', `P\\.?\\s?L\\.?\\s?C\\.?\\s?[([]?\\s?C\\.?\\s?S\\.?\\s?[)\\]]?`],
  ['PLC', `P\\.?\\s?L\\.?\\s?C\\.?(?:\\s?\\(\\s?Lab(?:ou?r)?\\.?\\s?\\))?`],
  ['PCrLJ', 'P\\.?\\s?Cr\\.?\\s?L\\.?\\s?J\\.?'],
  ['CLC', spaced('CLC')],
  ['MLD', spaced('MLD')],
  ['YLR', spaced('YLR')],
  ['PTD', spaced('PTD')],
  ['CLD', spaced('CLD')],
  ['PTCL', spaced('PTCL')],
  ['PSC', spaced('PSC')],
  ['SCP', spaced('SCP')],
];

/** Courts named inside PLD / PLJ citations, longest spelling first. */
const PLD_COURTS: [string, string][] = [
  ['SC (AJK)', '(?:Supreme\\s+Court|S\\.?\\s?C\\.?)\\s?[([]?\\s?AJ\\s?&?\\s?K(?:\\s?[)\\]])?'],
  ['SC', '(?:Supreme\\s+Court|S\\.?\\s?C\\.?)(?:\\s?\\(\\s?Pak\\.?\\s?\\))?'],
  ['FCC', '(?:Federal\\s+Constitutional\\s+Court|F\\.?\\s?C\\.?\\s?C\\.?)'],
  ['FSC', '(?:Federal\\s+Shariat\\s+Court|F\\.?\\s?S\\.?\\s?C\\.?)'],
  ['FC', '(?:Federal\\s+Court|F\\.?\\s?C\\.?)'],
  ['PC', '(?:Privy\\s+Council|P\\.?\\s?C\\.?)'],
  ['Lah', '(?:Lahore|Lah\\.?|Lhr\\.?)'],
  ['Kar', '(?:Karachi|Kar\\.?)'],
  ['Sindh', 'Sindh'],
  ['Sind', 'Sind\\.?'],
  ['Pesh', '(?:Peshawar|Pesh\\.?)'],
  ['Quetta', '(?:Quetta|Qta\\.?)'],
  ['Bal', '(?:Balochistan|Baluchistan|Bal\\.?)'],
  ['Isl', '(?:Islamabad|Isl\\.?)'],
  ['AJK', '(?:AJ\\s?&\\s?K|AJK|Azad\\s+(?:J\\s?&\\s?K|Jammu\\s+(?:and|&)\\s+Kashmir))'],
  ['GB', '(?:Gilgit[\\s-]Baltistan|G\\.?\\s?B\\.?)'],
  ['Dacca', '(?:Dacca|Dhaka)'],
];

/** Seats in Sindh High Court neutral citations. */
const SHC_SEATS = 'KHI|HYD|SUK|LAR|MPK';

const group = (list: [string, string][]) => list.map(([, p]) => `(${p})`).join('|');
/** index of the first defined capture among `count` groups starting at `from` */
const which = (m: RegExpExecArray, from: number, count: number) => {
  for (let i = 0; i < count; i++) if (m[from + i] !== undefined) return i;
  return -1;
};

/** what may stand between the report and the page number: "SCMR 16", "SCMR, 16", "SCMR-16", "SCMR page-16", "SCMR Note 16" (but not the year of the next one: "2013 SCMR, 2015 SCMR 353") */
const TO_PAGE = `\\s*(?:,\\s*(?!(?:19|20)\\d{2}\\s*[A-Z]))?(?:[-–—]\\s*)?(Note\\s+)?(?:(?:Page|p\\.)\\s*(?:[-–—]\\s*)?)?${PAGE}`;
/** a court named after a journal, which is no part of the citation: "(Karachi)", "[Trib.]", "SC", "Lahore" */
const JOURNAL_COURT = `(?:[([]\\s*[A-Z][a-z]+\\.?\\s*[)\\]]|[([]?\\s*(?:${PLD_COURTS.map(([, p]) => p).join('|')})\\s*[)\\]]?)`;
/** the West Pakistan High Court series of 1955 to 1970; judgments cite the same page with and without it */
const WEST_PAKISTAN = '(?:\\(?\\s*(?:W\\.?\\s?P\\.?|West\\s+Pakistan)\\s*\\)?\\s*)?';

const JOURNAL_RE = new RegExp(`${BEFORE}\\(?${YEAR}\\)?\\s*,?\\s*(?:${group(JOURNALS)})\\s*(?:${JOURNAL_COURT})?${TO_PAGE}`, 'gi');
const PLD_RE = new RegExp(
  `${BEFORE}(?:(${spaced('PLD')}|${spaced('PLJ')})\\s*\\(?${YEAR}\\)?|${YEAR}\\s*(${spaced('PLD')}|${spaced('PLJ')}))\\s*,?\\s*${WEST_PAKISTAN}[([]?\\s*(?:${group(PLD_COURTS)})\\s*[)\\]]?${TO_PAGE}`,
  'gi',
);
const NEUTRAL_RE = new RegExp(`${BEFORE}${YEAR}\\s+(SHC\\s+(?:${SHC_SEATS})|LHC|IHC|PHC|BHC)\\s+${PAGE}`, 'gi');

/** a report year that can exist: not a typo like "2077 SCMR 474" */
const okYear = (y: string) => Number(y) >= 1900 && Number(y) <= new Date().getFullYear();

const reporterOf = (raw: string) => (raw.replace(/[\s.]/g, '').toUpperCase() === 'PLJ' ? 'PLJ' : 'PLD');

/** Every citation in `text`, in order of appearance (overlapping matches collapse to the longest). */
export function findCitations(text: string): FoundCitation[] {
  const out: FoundCitation[] = [];
  let m: RegExpExecArray | null;

  JOURNAL_RE.lastIndex = 0;
  while ((m = JOURNAL_RE.exec(text))) {
    const j = which(m, 2, JOURNALS.length);
    const note = m[2 + JOURNALS.length];
    const page = m[3 + JOURNALS.length];
    if (!okYear(m[1])) continue;
    out.push({ cite: `${m[1]} ${JOURNALS[j][0]} ${note ? 'Note ' : ''}${Number(page)}`, start: m.index, end: m.index + m[0].length });
  }

  PLD_RE.lastIndex = 0;
  while ((m = PLD_RE.exec(text))) {
    const reporter = reporterOf(m[1] ?? m[4]);
    const year = m[2] ?? m[3];
    const c = which(m, 5, PLD_COURTS.length);
    const note = m[5 + PLD_COURTS.length];
    const page = m[6 + PLD_COURTS.length];
    if (!okYear(year)) continue;
    out.push({ cite: `${reporter} ${year} ${PLD_COURTS[c][0]} ${note ? 'Note ' : ''}${Number(page)}`, start: m.index, end: m.index + m[0].length });
  }

  NEUTRAL_RE.lastIndex = 0;
  while ((m = NEUTRAL_RE.exec(text))) {
    if (!okYear(m[1])) continue;
    out.push({ cite: `${m[1]} ${m[2].replace(/\s+/g, ' ').toUpperCase()} ${Number(m[3])}`, start: m.index, end: m.index + m[0].length });
  }

  out.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: FoundCitation[] = [];
  for (const c of out) {
    const last = kept[kept.length - 1];
    if (last && c.start < last.end) continue;
    kept.push(c);
  }
  return kept;
}

/** The normalised form of one citation as a person might type it, or null if it isn't one. */
export function normaliseCitation(s: string): string | null {
  const found = findCitations(s.trim());
  return found.length ? found[0].cite : null;
}

/** "PLD 2015 SC 354" → { journal: 'PLD', year: 2015, court: 'SC' } */
export function parseCitation(cite: string): { journal: string; year: number; court?: string } {
  let m = /^(PLD|PLJ) (\d{4}) (.+?) (?:Note )?\d+$/.exec(cite);
  if (m) return { journal: m[1], year: Number(m[2]), court: m[3] };
  m = /^(\d{4}) (SHC|LHC|IHC|PHC|BHC)\b/.exec(cite);
  if (m) return { journal: m[2], year: Number(m[1]), court: m[2] };
  m = /^(\d{4}) (.+?) (?:Note )?\d+$/.exec(cite);
  if (m) return { journal: m[2], year: Number(m[1]) };
  return { journal: '', year: 0 };
}

const CONNECTORS = new Set(['of', 'and', 'the', 'through', 'thr.', 'thr', 'others', 'other', 'another', 'ors', 'ors.', 'etc', 'etc.', '&', 'alias', '@', 'bin', 'binte', 'd/o', 's/o', 'w/o', 'de', 'ul', 'ud', 'al', 'e']);
const LEAD_DROP = /^(?:of|and|the case of|case of|in|for|through|&)\s+/i;

const startsCapital = (w: string) => /^[("“'‘[]?[A-Z0-9]/.test(w);

/**
 * The case name written just before a citation, e.g. "… in Muhammad Aslam v. The State (PLD 2015 SC 354)".
 * `floor` is where the previous citation ended, so one case name is never borrowed by the next citation.
 */
export function caseNameBefore(text: string, start: number, floor = 0): string | null {
  const from = Math.max(floor, start - 150);
  let pre = text.slice(from, start);
  // drop the bit between the name and the citation: "(", "[", ",", "reported as", "cited as", "reported in"
  pre = pre.replace(/(?:[\s,:;([\]–—-]|reported\s+(?:as|in|at)|cited\s+as|in\s+the\s+case\s+reported\s+as)*$/i, '');
  if (pre.length < 5) return null;

  const inRe = /\bIn\s+re[:.]?\s+([A-Z][^()[\];]{1,80})$/.exec(pre);
  if (inRe) return tidy(`In re ${inRe[1]}`);

  const vRe = /\s(v\.|vs\.?|versus|v\/s)\s/gi;
  let last: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = vRe.exec(pre))) last = m;
  if (!last) return null;

  let right = pre.slice(last.index + last[0].length).trim();
  if (!right || !startsCapital(right) || right.length > 90) return null;
  // a sentence break means the "v." belonged to something earlier
  if (/[.;:]\s+(?:[A-Z][a-z]+\s){2}/.test(right) && !/\b(?:Ltd|Pvt|Co|Corp|No|Inc|M\/s)\.\s/.test(right)) return null;
  if (/\(supra\)|\bsupra\b/i.test(right)) return null;
  // the name ends at a closing quote or bracket: "… Siddiqui’ 57.", "… Government of Punjab and others). 3."
  right = cutAtClose(right.replace(/[”’"](?![a-z]).*$/, '')).replace(/[\s,]+$/, '');
  if (!right) return null;

  const leftWords = pre.slice(0, last.index).trim().split(/\s+/);
  const picked: string[] = [];
  for (let i = leftWords.length - 1; i >= 0 && picked.length < 12; i--) {
    const w = leftWords[i];
    // the end of an earlier citation or bracket: "(AIR 1954 SC 459), Kohinoor Industries v. …", "Pakistan] [National Bank …"
    if (/\d\)[,;.]?$|[\]\[]/.test(w)) break;
    if (startsCapital(w) || CONNECTORS.has(w.toLowerCase())) {
      if (/[.;:]$/.test(w) && picked.length > 0 && !/^(?:[A-Z]\.|Ltd\.|Pvt\.|Co\.|M\/s\.|Mst\.|Mr\.|Dr\.|Ch\.|Syed\.|Sh\.|Govt\.|No\.)$/i.test(w) && !/^[A-Z][a-z]{0,3}\.$/.test(w) && !/^(?:[A-Z]\.)+$/.test(w)) break;
      picked.unshift(w);
    } else break;
  }
  // a name starts with a capital: trim connectors left over at the front
  while (picked.length && !startsCapital(picked[0])) picked.shift();
  // the word before "v." being something like "Supreme Court" in a sentence is not a party; need a real word
  if (!picked.length) return null;
  let left = picked.join(' ').replace(LEAD_DROP, '');
  // list markers and stray numbers: "3) Sirajuddin Paracha …", "(ii) …", "1. …", "401 (District Bar …"
  left = left.replace(/^(?:(?:\d{1,3}[).]|\(?[ivx]{1,5}\)|\(?[a-h]\)|\d+)\s*)+/i, '');
  left = left.replace(/^(?:[("“'‘[]+)/, '');
  if (!left) return null;
  if (left.length < 2 || /^(?:The|In|Of|And|See|Also|Case|Cases)$/i.test(left)) return null;
  // the case-of / titled prefix that is often capitalised at a sentence start
  left = left.replace(/^(?:In|See|Also|Titled|Reported|Case|The\s+case\s+of|In\s+the\s+case\s+of)\s+(?=[A-Z])/, '');
  const name = tidy(`${left} v. ${right}`);
  return name.length <= 140 ? name : null;
}

/** Cut at the first ")" or "]" that closes nothing: "… and others). 3." → "… and others" (keeps "(Pvt.) Ltd."). */
function cutAtClose(s: string) {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') {
      if (depth === 0) return s.slice(0, i);
      depth--;
    }
  }
  return s;
}

function tidy(s: string) {
  return s
    .replace(/\s+/g, ' ')
    .replace(/[\s,(“"‘'[”’]+$/, '')
    .replace(/^[\s,)”"’'\]]+/, '')
    .replace(/\(\s*$/, '')
    .trim();
}

export type Treatment = 'relied' | 'followed' | 'distinguished' | 'overruled' | 'referred';

const TREATMENTS: [Treatment, RegExp][] = [
  ['distinguished', /\bdistinguish(?:ed|able|ing)\b/i],
  ['followed', /\bfollowed\b/i],
  ['relied', /\brel(?:y|ies|ied|ying|iance)\b/i],
  ['referred', /\b(?:referred\s+to|reference\s+(?:is|was|may\s+be)\s+(?:made|placed))\b/i],
];

const OVERRULED = /\bover-?ruled\b/i;
/** "… (Pvt.) Ltd. v. X" goes on; "… the same. Learned counsel …" is a new sentence */
const NEW_SENTENCE = /^[\s)\]]*[.;]\s|[a-z]{4,}["”’)\]]*[.;]\s/;

/**
 * Whether the words around a citation say that this very case was overruled. A wrong "overruled" marks good law as
 * bad, so the wording must be plain: "<citation> was overruled", or "overruled the view taken in <case> (<citation>)".
 * The case that did the overruling, an objection overruled nearby and "has not been overruled" all say something else.
 */
function isOverruled(text: string, start: number, end: number, nextStart: number): boolean {
  const after = text.slice(end, Math.min(nextStart, end + 130));
  const said = /\b(?:was|were|is|are|been|stands?|stood)\s+(?:\w+\s+){0,2}over-?ruled\b|\bto\s+be\s+over-?ruled\s+and\s+we\s+do\s+so\b|,\s+over-?ruled\s+(?:in|by)\b/i.exec(after);
  if (said) {
    const upTo = after.slice(0, said.index + said[0].length);
    if (!NEW_SENTENCE.test(upTo) && !/\b(?:objections?|wherein|where|whereby|which|holding|held\s+that)\b|\b(?:not|never)\s+(?:\w+\s+){0,2}over-?ruled/i.test(upTo)) return true;
  }

  let before = text.slice(Math.max(0, start - 160), start);
  if (!OVERRULED.test(before)) return false;
  before = before.slice(findCitations(before).pop()?.end ?? 0);
  const parts = before.split(/\bover-?ruled\b/i);
  if (parts.length < 2) return false;
  if (/\b(?:was|were|is|are|be|been|being|stands?|stood)\s+(?:\w+\s+){0,2}$|\b(?:not|never)\s+$/i.test(parts[parts.length - 2])) return false;
  // what was overruled: the case itself, or "the law laid down in" it
  const name = parts[parts.length - 1].replace(/^\s+(?:the\s+)?(?:\w+\s+){0,2}(?:view|law|ratio|principles?|judgment|decision|dictum|dicta|findings?)\s[^.;]{0,50}?\bin\s/i, ' ');
  return /^\s+\S/.test(name) && !NEW_SENTENCE.test(name) && !/\b(?:in|by|vide|and|objections?|same)\b/i.test(name.replace(/\band\s+(?:others|another|\d)/gi, ''));
}

/** How the judgment treats a citation, read from the words around it (a heuristic). */
export function treatmentNear(text: string, start: number, end: number, nextStart = text.length): Treatment[] {
  const before = text.slice(Math.max(0, start - 160), start);
  const after = text.slice(end, Math.min(nextStart, end + 80));
  const hay = `${before} ${after}`;
  const near = TREATMENTS.filter(([, re]) => re.test(hay)).map(([k]) => k);
  return isOverruled(text, start, end, nextStart) ? ['overruled', ...near] : near;
}

/** Compact form for searching: "PLD 2015 S.C. 354" and "pld2015sc354" compare equal. */
export const compactCitation = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
