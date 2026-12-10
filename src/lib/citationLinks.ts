/** Both directions of citation for one judgment: the reported cases it cites, and the judgments here that cite it. */
import { findCitations } from './citations';
import type { CitedIndex, CitedPrecedent } from './precedents';

export type CitesRow = { cite: string; title?: string; ourId?: string; count: number };
export type CitedByInfo = { cite: string; count: number; ids: string[] };

export function citationLinks(
  index: CitedIndex,
  judgmentId: string,
  ownCitation: string | undefined,
  body: string[],
): { cites: CitesRow[]; citedBy: CitedByInfo | null } {
  const byCite = new Map<string, CitedPrecedent>(index.list.map((p) => [p.citation, p]));
  const own = new Set(ownCitation ? findCitations(ownCitation).map((c) => c.cite) : []);

  const seen = new Set<string>();
  const cites: CitesRow[] = [];
  for (const c of findCitations(body.join('\n'))) {
    if (own.has(c.cite) || seen.has(c.cite)) continue;
    seen.add(c.cite);
    const p = byCite.get(c.cite);
    cites.push({ cite: c.cite, title: p?.title, ourId: p?.ourId && p.ourId !== judgmentId ? p.ourId : undefined, count: p?.count ?? 0 });
  }
  // our own copies first, then the most cited
  cites.sort((a, b) => Number(!!b.ourId) - Number(!!a.ourId) || b.count - a.count);

  let citedBy: CitedByInfo | null = null;
  for (const p of index.list) {
    if (p.ourId !== judgmentId && !own.has(p.citation)) continue;
    const ids = p.citedBy.filter((id) => id !== judgmentId);
    if (!citedBy || p.count > citedBy.count) citedBy = { cite: p.citation, count: p.count, ids };
  }
  return { cites, citedBy };
}
