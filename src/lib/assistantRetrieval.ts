/**
 * Finds the few library passages an AI answer should be grounded on: judgments (public/caselaw) and statute summaries
 * (src/data/library.ts via repo). Runs in the browser on files we already ship, so only the chosen short passages
 * ever leave the device with the question. Kept small on purpose: every passage costs tokens.
 */
import type { Statute } from '../types';
import { citationLine, officialHref, type JudgmentText, type OfficialJudgment } from './caselaw';
import type { Passage } from '../../supabase/functions/assistant/core';

export type { Passage };

export const MAX_JUDGMENTS = 3;
export const MAX_STATUTES = 2;
export const PASSAGE_CHARS = 900;

const STOP = new Set(
  'a an and are as at be by can do does for from has have how i if in into is it its may me my of on or our shall should the their there this to under was what when where which who whom why will with would you your about any case court law pakistan please tell explain'.split(
    ' ',
  ),
);

/** Common Urdu legal words → the English our library is written in. */
const URDU: [string, string[]][] = [
  ['ضمانت', ['bail']],
  ['قبل از گرفتاری', ['pre-arrest', 'bail']],
  ['قتل', ['qatl', 'murder', '302']],
  ['طلاق', ['talaq', 'divorce']],
  ['خلع', ['khula']],
  ['نان نفقہ', ['maintenance']],
  ['خرچہ', ['maintenance']],
  ['حضانت', ['custody']],
  ['تحویل', ['custody']],
  ['کرایہ', ['rent', 'tenant']],
  ['بے دخلی', ['ejectment', 'eviction']],
  ['وراثت', ['inheritance', 'succession']],
  ['جائیداد', ['property']],
  ['زمین', ['land']],
  ['معاہدہ', ['contract', 'agreement']],
  ['دھوکہ', ['cheating', 'fraud']],
  ['چیک', ['cheque', '489-f']],
  ['حکم امتناعی', ['injunction']],
  ['اپیل', ['appeal']],
  ['نظرثانی', ['revision', 'review']],
  ['رٹ', ['writ', '199']],
  ['آئین', ['constitution']],
  ['ایف آئی آر', ['fir', '154']],
  ['منشیات', ['narcotics']],
  ['گواہ', ['witness']],
  ['شہادت', ['evidence']],
  ['میعاد', ['limitation']],
  ['ہراسانی', ['harassment']],
  ['ملازمت', ['service', 'employment']],
  ['پنشن', ['pension']],
  ['ٹیکس', ['tax']],
  ['ڈکیتی', ['dacoity', 'robbery']],
  ['چوری', ['theft']],
  ['اغوا', ['abduction', 'kidnapping']],
  ['زنا', ['zina']],
  ['دفعہ', ['section']],
];

/** Search words for a question: English words (minus filler), section numbers, and Urdu terms mapped to English. */
export function queryTerms(question: string): string[] {
  const out = new Set<string>();
  for (const [ur, en] of URDU) if (question.includes(ur)) en.forEach((w) => out.add(w));
  for (const raw of question.toLowerCase().split(/[^a-z0-9-]+/)) {
    const w = raw.replace(/^-+|-+$/g, '');
    if (!w || STOP.has(w)) continue;
    if (w.length >= 3 || /\d/.test(w)) out.add(w);
  }
  return [...out];
}

/** How rare each term is across the documents (rarer = more telling). */
function weights(terms: string[], hays: string[]): Map<string, number> {
  const n = hays.length || 1;
  const w = new Map<string, number>();
  for (const t of terms) {
    let df = 0;
    for (const h of hays) if (h.includes(t)) df++;
    w.set(t, df ? Math.log(1 + n / df) : 0);
  }
  return w;
}

function score(hay: string, w: Map<string, number>): number {
  let s = 0;
  for (const [t, v] of w) if (v && hay.includes(t)) s += v;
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

/** The paragraphs of a judgment that match best, joined and clipped to `limit` characters, in reading order. */
export function bestParagraphs(body: string[], terms: string[], limit = PASSAGE_CHARS): string {
  const w = weights(terms, body.map((p) => p.toLowerCase()));
  const picked = body
    .map((p, i) => ({ p, i, s: score(p.toLowerCase(), w) }))
    .filter((x) => x.s > 0 && x.p.length > 40)
    .sort((a, b) => b.s - a.s)
    .slice(0, 2)
    .sort((a, b) => a.i - b.i);
  const text = picked.map((x) => x.p.replace(/\s+/g, ' ').trim()).join(' … ');
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

export interface StatuteHit {
  statute: Statute;
  section: Statute['sections'][number];
}

export function rankStatuteSections(statutes: Statute[], terms: string[], max = MAX_STATUTES): StatuteHit[] {
  if (!terms.length) return [];
  const all = statutes.flatMap((statute) => statute.sections.map((section) => ({ statute, section })));
  const hays = all.map(({ statute, section }) => `${statute.title} ${statute.year} section ${section.no} ${section.heading} ${section.heading} ${section.text}`.toLowerCase());
  const w = weights(terms, hays);
  return all
    .map((h, i) => ({ h, s: score(hays[i], w) + (terms.includes(h.section.no.toLowerCase()) ? 3 : 0) }))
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
}

/** Up to 3 judgment passages and 2 statute summaries for a question, tagged P1…P5. */
export async function retrievePassages(question: string, src: RetrievalSources): Promise<Passage[]> {
  const terms = queryTerms(question);
  const index = await src.loadIndex().catch(() => [] as OfficialJudgment[]);
  const judgments = rankJudgments(index, terms);
  const texts = await Promise.all(judgments.map((j) => src.loadText(j.id).catch(() => null)));
  const out: Omit<Passage, 'tag'>[] = [];
  judgments.forEach((j, i) => {
    const body = texts[i]?.body ?? [];
    const text = bestParagraphs(body, terms) || j.summary.slice(0, PASSAGE_CHARS);
    if (text) out.push({ kind: 'judgment', id: j.id, citation: citationLine(j), href: officialHref(j.id), text });
  });
  for (const { statute, section } of rankStatuteSections(src.statutes, terms)) {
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
