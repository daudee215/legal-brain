/**
 * Finds the few library passages an AI answer should be grounded on: judgments (public/caselaw) and statute summaries
 * (src/data/library.ts via repo). Runs in the browser on files we already ship, so only the chosen short passages
 * ever leave the device with the question. Kept small on purpose: every passage costs tokens.
 *
 * When Smart search (src/lib/semantic) is already loaded on this device, judgments and statute sections are ranked
 * by meaning blended with the keyword ranking, so an Urdu or loosely worded question still finds the right
 * passages; otherwise the keyword ranking alone is used.
 */
import type { Statute } from '../types';
import { citationLine, officialHref, type JudgmentText, type OfficialJudgment } from './caselaw';
import type { Passage } from '../../supabase/functions/assistant/core';
import { fuseRanks, type SemanticHit } from './semantic/vectors';
import { urduToEnglish } from './urduGlossary';

export type { Passage };

export const MAX_JUDGMENTS = 3;
export const MAX_STATUTES = 2;
export const PASSAGE_CHARS = 900;

const STOP = new Set(
  'a an and are as at be by can do does for from has have how i if in into is it its may me my of on or our shall should the their there this to under was what when where which who whom why will with would you your about any case court law pakistan please tell explain'.split(
    ' ',
  ),
);

/** Search words for a question: English words (minus filler), section numbers, and Urdu terms mapped to English. */
export function queryTerms(question: string): string[] {
  const out = new Set<string>();
  urduToEnglish(question).forEach((w) => out.add(w));
  for (const raw of question.toLowerCase().split(/[^a-z0-9-]+/)) {
    const w = raw.replace(/^-+|-+$/g, '');
    if (!w || STOP.has(w)) continue;
    if (w.length >= 3 || /\d/.test(w)) out.add(w);
  }
  return [...out];
}

/**
 * A term as a whole word: "rent" is not in "inherent". Singular or plural either way, and "pre-arrest", "489-f" with
 * a hyphen, a space or neither. Group 1 is what stands before it.
 */
function wordSource(term: string): string {
  const word = term.replace(/[-\s]+/g, '[-\\s]?');
  let forms = `${word}(?:e?s)?`;
  if (/\d/.test(term)) forms = word;
  else if (term.length > 4 && /(?:ies|[^aeiou]y)$/.test(term)) forms = `${word.replace(/(?:ies|y)$/, '')}(?:y|ies)`;
  else if (term.length > 3 && /es$/.test(term)) forms = `${word.slice(0, -2)}(?:es?|s)?`;
  else if (term.length > 3 && /[^su]s$/.test(term)) forms = `${word.slice(0, -1)}s?`;
  return `(^|[^a-z0-9])${forms}(?![a-z0-9])`;
}
const wordRes = new Map<string, RegExp>();
function has(hay: string, term: string): boolean {
  let re = wordRes.get(term);
  if (!re) wordRes.set(term, (re = new RegExp(wordSource(term))));
  return re.test(hay);
}

/** How rare each term is across the documents (rarer = more telling). */
function weights(terms: string[], hays: string[]): Map<string, number> {
  const n = hays.length || 1;
  const w = new Map<string, number>();
  for (const t of terms) {
    let df = 0;
    for (const h of hays) if (has(h, t)) df++;
    w.set(t, df ? Math.log(1 + n / df) : 0);
  }
  return w;
}

function score(hay: string, w: Map<string, number>): number {
  let s = 0;
  for (const [t, v] of w) if (v && has(hay, t)) s += v;
  return s;
}

const judgmentHay = (j: OfficialJudgment) =>
  `${j.title} ${j.title} ${j.caseNo} ${j.citation ?? ''} ${j.tags.join(' ')} ${j.statutesCited.join(' ')} ${j.summary}`.toLowerCase();

/** The judgments that best match, best first. */
export function rankJudgments(index: OfficialJudgment[], terms: string[], max = MAX_JUDGMENTS): OfficialJudgment[] {
  if (!terms.length) return [];
  const hays = index.map(judgmentHay);
  const w = weights(terms, hays);
  return index
    .map((j, i) => ({ j, s: score(hays[i], w) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (a.j.date < b.j.date ? 1 : -1))
    .slice(0, max)
    .map((x) => x.j);
}

/** Up to `size` characters of a paragraph, around the stretch that holds the most telling question words. */
function windowOf(p: string, w: Map<string, number>, size: number): string {
  if (p.length <= size) return p;
  const low = p.toLowerCase();
  const at = [...w]
    .filter(([, v]) => v > 0)
    .flatMap(([t, v]) => [...low.matchAll(new RegExp(wordSource(t), 'g'))].map((m) => ({ t, v, from: m.index! + m[1].length, to: m.index! + m[0].length })))
    .sort((a, b) => a.from - b.from);
  let best = { s: 0, from: 0, to: 0 };
  at.forEach((first, i) => {
    const seen = new Set<string>();
    let s = 0;
    let to = first.to;
    for (let k = i; k < at.length && at[k].to - first.from <= size - 40; k++) {
      if (seen.has(at[k].t)) continue;
      seen.add(at[k].t);
      s += at[k].v;
      to = at[k].to;
    }
    if (s > best.s) best = { s, from: first.from, to };
  });
  const room = size - 2; // an "…" at each cut end
  const start = Math.max(0, Math.min(Math.round((best.from + best.to - room) / 2), p.length - room));
  let text = p.slice(start, start + room);
  if (start > 0) text = `…${text.replace(/^\S{0,15}\s/, '')}`;
  if (start + room < p.length) text = `${text.replace(/\s\S{0,15}$/, '')}…`;
  return text;
}

const BEST_CHARS = 550;
const GAP = ' … ';

/**
 * The two paragraphs of a judgment that match best, in reading order, within `limit` characters. The best one gets its
 * space first, and a long paragraph is cut around the words that matched, not from its start.
 */
export function bestParagraphs(body: string[], terms: string[], limit = PASSAGE_CHARS): string {
  const w = weights(terms, body.map((p) => p.toLowerCase()));
  const [best, second] = body
    .map((p, i) => ({ p: p.replace(/\s+/g, ' ').trim(), i, s: score(p.toLowerCase(), w) }))
    .filter((x) => x.s > 0 && x.p.length > 40)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2);
  if (!best) return '';
  if (!second) return windowOf(best.p, w, limit);
  const first = windowOf(best.p, w, Math.max(BEST_CHARS, limit - GAP.length - second.p.length));
  const rest = windowOf(second.p, w, limit - GAP.length - first.length);
  return (best.i < second.i ? [first, rest] : [rest, first]).join(GAP);
}

export interface StatuteHit {
  statute: Statute;
  section: Statute['sections'][number];
}

/** Said of any section, so they pick none out. */
const EVERY_SECTION = new Set(['section', 'sections', 'article', 'articles', 'act', 'ordinance', 'code', 'provision', 'provisions']);

/**
 * The sections that best match. One word in passing is not enough: it must be in the section's number or heading, or
 * be a word no other section has, or a second word must match too.
 */
export function rankStatuteSections(statutes: Statute[], question: string[], max = MAX_STATUTES): StatuteHit[] {
  const terms = question.filter((t) => !EVERY_SECTION.has(t));
  if (!terms.length) return [];
  const all = statutes.flatMap((statute) => statute.sections.map((section) => ({ statute, section })));
  const hays = all.map(({ statute, section }) => `${statute.title} ${statute.year} section ${section.no} ${section.heading} ${section.heading} ${section.text}`.toLowerCase());
  const w = weights(terms, hays);
  const rare = Math.log(1 + hays.length); // the weight of a word that only one section has
  return all
    .map((h, i) => {
      const inText = terms.filter((t) => has(hays[i], t));
      const named = terms.includes(h.section.no.toLowerCase());
      const told = named || inText.length > 1 || inText.some((t) => has(h.section.heading.toLowerCase(), t) || w.get(t)! >= rare);
      return { h, s: told ? score(hays[i], w) + (named ? 3 : 0) : 0 };
    })
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map((x) => x.h);
}

export const statuteHref = (statuteId: string, sectionNo: string) => `/app/laws/${statuteId}/#s-${encodeURIComponent(sectionNo)}`;

export interface RetrievalSources {
  loadIndex(): Promise<OfficialJudgment[]>;
  loadText(id: string): Promise<JudgmentText | null>;
  statutes: Statute[];
  /** meaning-based ranking, when available (null = not available: keyword ranking only) */
  semantic?: (set: 'caselaw' | 'sections', text: string, k: number) => Promise<SemanticHit[] | null>;
}

/** Keyword ranking and meaning ranking merged (reciprocal-rank fusion); keyword ranking alone without hits. */
export function blendRanked<T>(byWords: T[], hits: SemanticHit[] | null, all: T[], idOf: (x: T) => string, max: number): T[] {
  if (!hits?.length) return byWords.slice(0, max);
  const byId = new Map(all.map((x) => [idOf(x), x] as const));
  const byMeaning = hits.map((h) => h.id).filter((id) => byId.has(id)).slice(0, 20);
  return fuseRanks([byMeaning, byWords.slice(0, 20).map(idOf)])
    .slice(0, max)
    .map((id) => byId.get(id)!);
}

const sectionId = (h: StatuteHit) => `${h.statute.id}#${h.section.no}`;

/** Up to 3 judgment passages and 2 statute summaries for a question, tagged P1…P5. */
export async function retrievePassages(question: string, src: RetrievalSources): Promise<Passage[]> {
  const terms = queryTerms(question);
  const [index, judgmentHits, sectionHits] = await Promise.all([
    src.loadIndex().catch(() => [] as OfficialJudgment[]),
    src.semantic?.('caselaw', question, 20).catch(() => null) ?? null,
    src.semantic?.('sections', question, 10).catch(() => null) ?? null,
  ]);
  const judgments = blendRanked(rankJudgments(index, terms, 20), judgmentHits, index, (j) => j.id, MAX_JUDGMENTS);
  const texts = await Promise.all(judgments.map((j) => src.loadText(j.id).catch(() => null)));
  const out: Omit<Passage, 'tag'>[] = [];
  judgments.forEach((j, i) => {
    const body = texts[i]?.body ?? [];
    const text = bestParagraphs(body, terms) || j.summary.slice(0, PASSAGE_CHARS);
    if (text) out.push({ kind: 'judgment', id: j.id, citation: citationLine(j), href: officialHref(j.id), text });
  });
  const allSections = src.statutes.flatMap((statute) => statute.sections.map((section) => ({ statute, section })));
  for (const { statute, section } of blendRanked(rankStatuteSections(src.statutes, terms, 20), sectionHits, allSections, sectionId, MAX_STATUTES)) {
    out.push({
      kind: 'statute',
      id: `${statute.id}#${section.no}`,
      citation: `${statute.title} ${statute.year}, section ${section.no} (${section.heading})`,
      href: statuteHref(statute.id, section.no),
      text: `Summary, not the official text: ${section.text}`,
    });
  }
  return out.map((p, i) => ({ ...p, tag: `P${i + 1}` }));
}
