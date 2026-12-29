/**
 * The index of statutes taken from the official code websites (Pakistan Code, Punjab Code, Sindh Code, KP Code,
 * Balochistan Code) by scripts/fetch-statutes.mjs, shipped as static files under public/statutes/.
 * Titles, numbers, dates and links only — the text stays on the official site.
 */
import type { Jurisdiction } from '../types';
import { listUrl } from './listVersion';

export type IndexProvince = Exclude<Jurisdiction, 'ICT'>;

export interface IndexedStatute {
  id: string;
  title: string;
  year: number;
  /** Act, Ordinance, Order, Regulation, Rules or Code */
  kind: string;
  province: IndexProvince;
  /** e.g. "XX of 1975", "Act No. XXIII of 2025" */
  no?: string;
  /** promulgation date, YYYY-MM-DD */
  date?: string;
  /** category or department as the official site lists it */
  dept?: string;
  /** the law's own page on the official site */
  url: string;
  /** the official PDF, when known */
  pdf?: string;
  /** the official title says it was repealed */
  repealed?: boolean;
}

export interface IndexSource {
  id: string;
  province: IndexProvince;
  name: string;
  site: string;
  /** result of the last refresh attempt */
  status: 'ok' | 'unreachable' | 'failed';
  error?: string;
  count: number;
  withPdf?: number;
  /** last refresh attempt */
  checkedAt?: string;
  /** last successful refresh */
  updatedAt?: string;
}

export interface StatuteIndex {
  generatedAt: string;
  sources: IndexSource[];
  laws: IndexedStatute[];
  /** sources whose list could not be loaded just now; the next loadStatuteIndex() asks for them again */
  failed: string[];
}

let indexPromise: Promise<StatuteIndex> | null = null;
const lists = new Map<string, IndexedStatute[]>();

/** Every source's list (each fetched once per page load). A source whose file fails to load is left out and named in `failed`. */
export function loadStatuteIndex(): Promise<StatuteIndex> {
  if (indexPromise) return indexPromise;
  const loading = (async () => {
    const r = await fetch('/statutes/meta.json');
    if (!r.ok) throw new Error(`statutes meta ${r.status}`);
    const meta = (await r.json()) as { generatedAt: string; sources: IndexSource[] };
    const failed: string[] = [];
    await Promise.all(
      meta.sources.map(async (s) => {
        if (!s.count || lists.has(s.id)) return;
        try {
          const res = await fetch(listUrl(`/statutes/${s.id}.json`));
          if (!res.ok) throw new Error(`${s.id} ${res.status}`);
          const rows = (await res.json()) as Omit<IndexedStatute, 'province'>[];
          lists.set(
            s.id,
            rows.map((l) => ({ ...l, province: s.province })),
          );
        } catch {
          failed.push(s.id);
        }
      }),
    );
    return { generatedAt: meta.generatedAt, sources: meta.sources, laws: meta.sources.flatMap((s) => lists.get(s.id) ?? []), failed };
  })();
  indexPromise = loading;
  loading.then(
    (i) => {
      if (i.failed.length) indexPromise = null;
    },
    () => {
      indexPromise = null;
    },
  );
  return loading;
}

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’'`]/g, '').replace(/[^a-z0-9\s]+/g, ' ');

const titleKey = (t: string) =>
  fold(t.replace(/\([^)]*\)/g, ' '))
    .replace(/\bthe\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The official index entry for one of our summarised statutes: same province, and the same title once
 * "The", bracketed abbreviations ("(CrPC)") and punctuation are ignored — with the year, or without one for
 * titles that have none (the Constitution).
 */
export function findOfficialEntry(laws: IndexedStatute[], s: { title: string; year: number; jurisdiction: Jurisdiction }): IndexedStatute | undefined {
  const province = s.jurisdiction === 'ICT' ? 'Federal' : s.jurisdiction;
  const withYear = titleKey(`${s.title} ${s.year}`);
  const bare = titleKey(s.title);
  const mine = laws.filter((l) => l.province === province && !l.repealed);
  return mine.find((l) => titleKey(l.title) === withYear) ?? mine.find((l) => titleKey(l.title) === bare);
}

/**
 * Every word of `query` must appear in the title, year, number, kind or department. Laws whose title holds all
 * the words come first; then newest first. The titles are in English, so a query in Urdu alone finds nothing here.
 */
export function searchStatuteIndex(laws: IndexedStatute[], query: string, province: IndexProvince | '' | 'ICT'): IndexedStatute[] {
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  const inProvince = province ? laws.filter((l) => l.province === province) : laws;
  if (!tokens.length) return query.trim() ? [] : inProvince;
  const scored: { l: IndexedStatute; title: boolean }[] = [];
  for (const l of inProvince) {
    const title = fold(l.title);
    const hay = `${title} ${l.year} ${fold(l.no ?? '')} ${fold(l.kind)} ${fold(l.dept ?? '')}`;
    if (!tokens.every((t) => hay.includes(t))) continue;
    scored.push({ l, title: tokens.every((t) => title.includes(t)) });
  }
  return scored.sort((a, b) => Number(b.title) - Number(a.title) || b.l.year - a.l.year).map((x) => x.l);
}
