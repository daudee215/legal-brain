/**
 * "Most cited" precedents: built by scripts/build-precedents.mjs from the citations inside the judgments
 * in the Case Law library (public/caselaw/precedents.json). Facts only — citation, the case name as the
 * citing judgments write it, and who cites it.
 */
import { compactCitation, normaliseCitation, parseCitation } from './citations';
import { listUrl } from './listVersion';
import { searchTokens } from './search';

export interface PrecedentsMeta {
  /** judgments scanned */
  judgments: number;
  /** judgments that cite at least one earlier case */
  withCitations: number;
  /** distinct citations found */
  distinct: number;
  /** citations in the file (fewer than `distinct` only when single-mention ones were left out) */
  listed: number;
  /** citation–judgment pairs */
  mentions: number;
  minCount: number;
  generatedAt: string;
}

export interface TreatmentCounts {
  relied: number;
  followed: number;
  distinguished: number;
  overruled: number;
  referred: number;
}

export interface CitedPrecedent {
  citation: string;
  /** case name read from the citing judgments; may need checking */
  title?: string;
  /** number of judgments in the library that cite it */
  count: number;
  /** ids of citing judgments, newest first (capped; `count` is the full number) */
  citedBy: string[];
  treatment: TreatmentCounts;
  /** our own copy of the cited judgment, when the library holds it */
  ourId?: string;
  journal: string;
  year: number;
  court?: string;
  /** lower-case search text */
  hay: string;
}

interface RawRow {
  c: string;
  t?: string;
  n: number;
  i: number[];
  x?: Partial<Record<'r' | 'f' | 'd' | 'o' | 'rf', number>>;
  h?: string;
}
export interface RawPrecedents {
  v: number;
  m: PrecedentsMeta;
  j: string[];
  p: RawRow[];
}

export interface CitedIndex {
  meta: PrecedentsMeta;
  list: CitedPrecedent[];
}

export function decodePrecedents(raw: RawPrecedents): CitedIndex {
  // Version 1 files counted "overruled" wherever the word stood near a citation, so most of those counts sit on the
  // case that did the overruling, or on an objection. They are left out until the list is built again (version 2).
  const overruledChecked = raw.v >= 2;
  const list = raw.p.map((r): CitedPrecedent => {
    const { journal, year, court } = parseCitation(r.c);
    const x = r.x ?? {};
    return {
      citation: r.c,
      title: r.t,
      count: r.n,
      citedBy: r.i.map((k) => raw.j[k]).filter(Boolean),
      treatment: { relied: x.r ?? 0, followed: x.f ?? 0, distinguished: x.d ?? 0, overruled: overruledChecked ? (x.o ?? 0) : 0, referred: x.rf ?? 0 },
      ourId: r.h,
      journal,
      year,
      court,
      hay: `${r.c} ${compactCitation(r.c)} ${r.t ?? ''}`.toLowerCase(),
    };
  });
  return { meta: raw.m, list };
}

let promise: Promise<CitedIndex> | null = null;

/** The whole index (about 2 MB), fetched once per page load. */
export function loadCitedPrecedents(): Promise<CitedIndex> {
  if (!promise) {
    promise = fetch(listUrl('/caselaw/precedents.json'))
      .then((r) => {
        if (!r.ok) throw new Error(`precedents ${r.status}`);
        return r.json() as Promise<RawPrecedents>;
      })
      .then(decodePrecedents)
      .catch((e) => {
        promise = null; // let the next visit try again
        throw e;
      });
  }
  return promise;
}

/**
 * Search by citation, case name, journal or year. A query that is itself a citation ("p l d 2015 s.c. 354")
 * finds that citation however it is spaced; otherwise every word must appear.
 */
export function searchCited(list: CitedPrecedent[], query: string, journal = ''): CitedPrecedent[] {
  const byJournal = journal ? list.filter((p) => p.journal === journal) : list;
  const q = query.trim();
  if (!q) return byJournal;
  const exact = normaliseCitation(q);
  if (exact) {
    const hit = byJournal.filter((p) => p.citation === exact);
    if (hit.length) return hit;
  }
  const compact = compactCitation(q);
  const tokens = searchTokens(q);
  return byJournal.filter((p) => (compact.length >= 6 && p.hay.includes(compact)) || tokens.every((t) => p.hay.includes(t)));
}

/** The citation a person typed in full, when the list doesn't have it: whatever searchCited returns is then a different case. */
export function unlistedCitation(list: CitedPrecedent[], query: string): string | null {
  const cite = normaliseCitation(query);
  return cite && !list.some((p) => p.citation === cite) ? cite : null;
}

/** Journals present, most used first. */
export function journalsOf(list: CitedPrecedent[]): [string, number][] {
  const n = new Map<string, number>();
  for (const p of list) n.set(p.journal, (n.get(p.journal) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]);
}

const COURT_NAMES: Record<string, string> = {
  SC: 'Supreme Court',
  FCC: 'Federal Constitutional Court',
  'SC (AJK)': 'Supreme Court (AJK)',
  FSC: 'Federal Shariat Court',
  FC: 'Federal Court',
  PC: 'Privy Council',
  Lah: 'Lahore High Court',
  LHC: 'Lahore High Court',
  Kar: 'Sindh High Court',
  Sindh: 'Sindh High Court',
  Sind: 'Sindh High Court',
  SHC: 'Sindh High Court',
  Pesh: 'Peshawar High Court',
  PHC: 'Peshawar High Court',
  Quetta: 'Balochistan High Court',
  Bal: 'Balochistan High Court',
  BHC: 'Balochistan High Court',
  Isl: 'Islamabad High Court',
  IHC: 'Islamabad High Court',
  AJK: 'AJK High Court',
  Dacca: 'Dacca High Court',
};

/** The court a citation names, when it names one ("PLD 2015 SC 354" → Supreme Court; "2014 SCMR 1" → Supreme Court). */
export function courtOfCitation(p: Pick<CitedPrecedent, 'journal' | 'court'>): string | undefined {
  if (p.court) return COURT_NAMES[p.court] ?? (p.court.startsWith('SHC') ? COURT_NAMES.SHC : undefined);
  if (p.journal === 'SCMR' || p.journal === 'SCP' || p.journal === 'PSC') return 'Supreme Court';
  return undefined;
}

/** Link to a citation's entry in the "Most cited" list. */
export const citedHref = (citation: string) => `/app/precedents/?tab=cited&q=${encodeURIComponent(citation)}`;

/**
 * The judgments of ours each judgment cites, by citation or by case number (public/caselaw/case-links.json,
 * scripts/lib/caseRefs.mjs), in both directions.
 */
export interface CaseLinks {
  /** citing id → [our id, the reference as the judgment writes it][] */
  cites: Map<string, [string, string][]>;
  /** our id → ids of the judgments that cite it */
  citedBy: Map<string, string[]>;
}

export function decodeCaseLinks(raw: { v: number; l: Record<string, [string, string][]> }): CaseLinks {
  const cites = new Map(Object.entries(raw.l));
  const citedBy = new Map<string, string[]>();
  for (const [from, list] of cites) for (const [to] of list) citedBy.set(to, [...(citedBy.get(to) ?? []), from]);
  return { cites, citedBy };
}

let linksPromise: Promise<CaseLinks> | null = null;
export function loadCaseLinks(): Promise<CaseLinks> {
  linksPromise ??= fetch(listUrl('/caselaw/case-links.json'))
    .then((r) => {
      if (!r.ok) throw new Error(`case links ${r.status}`);
      return r.json();
    })
    .then(decodeCaseLinks)
    .catch((e) => {
      linksPromise = null;
      throw e;
    });
  return linksPromise;
}
