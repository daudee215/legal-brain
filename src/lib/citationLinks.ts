/** Both directions of citation for one judgment: the cases it cites, and the judgments here that cite it. */
import { findCitations } from './citations';
import type { CaseLinks, CitedIndex, CitedPrecedent } from './precedents';

/** `byNumber`: cited by its case number ("W.P. No. 1343-P/2020"), not a law report. */
export type CitesRow = { cite: string; title?: string; ourId?: string; count: number; byNumber?: boolean };
/** `cite` is empty when the citing judgments name this one only by its case number. */
export type CitedByInfo = { cite: string; count: number; ids: string[] };

export function citationLinks(
  index: CitedIndex,
  judgmentId: string,
  ownCitation: string | undefined,
  body: string[],
  links?: CaseLinks,
): { cites: CitesRow[]; citedBy: CitedByInfo | null } {
  const byCite = new Map<string, CitedPrecedent>(index.list.map((p) => [p.citation, p]));
  const own = new Set(ownCitation ? findCitations(ownCitation).map((c) => c.cite) : []);
  const ours = new Map((links?.cites.get(judgmentId) ?? []).map(([id, ref]) => [ref, id]));

  const seen = new Set<string>();
  const cites: CitesRow[] = [];
  for (const c of findCitations(body.join('\n'))) {
    if (own.has(c.cite) || seen.has(c.cite)) continue;
    seen.add(c.cite);
    const p = byCite.get(c.cite);
    const ourId = p?.ourId && p.ourId !== judgmentId ? p.ourId : ours.get(c.cite);
    cites.push({ cite: c.cite, title: p?.title, ourId, count: p?.count ?? 0 });
  }
  // Cases it names only by case number, matched to our copies.
  const linked = new Set(cites.map((c) => c.ourId).filter(Boolean));
  for (const [ref, id] of ours) if (!seen.has(ref) && !linked.has(id)) cites.push({ cite: ref, ourId: id, count: 0, byNumber: true });
  // our own copies first, then the most cited
  cites.sort((a, b) => Number(!!b.ourId) - Number(!!a.ourId) || b.count - a.count);

  let citedBy: CitedByInfo | null = null;
  for (const p of index.list) {
    if (p.ourId !== judgmentId && !own.has(p.citation)) continue;
    const ids = p.citedBy.filter((id) => id !== judgmentId);
    if (!citedBy || p.count > citedBy.count) citedBy = { cite: p.citation, count: p.count, ids };
  }
  // Judgments that cite this one but are not in the precedents list (cited once, or by case number).
  const extra = (links?.citedBy.get(judgmentId) ?? []).filter((id) => id !== judgmentId && !citedBy?.ids.includes(id));
  if (extra.length) {
    citedBy = citedBy
      ? { ...citedBy, count: citedBy.count + extra.length, ids: [...citedBy.ids, ...extra] }
      : { cite: '', count: extra.length, ids: extra };
  }
  return { cites, citedBy };
}
