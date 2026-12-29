'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { officialHref } from '../../lib/caselaw';
import { citationLinks, type CitedByInfo, type CitesRow } from '../../lib/citationLinks';
import { citedHref, loadCaseLinks, loadCitedPrecedents, type CaseLinks, type CitedIndex } from '../../lib/precedents';
import { Card } from '../ui';
import { useJudgmentRows } from './useJudgmentLists';

const SHOW = 12;

export type JudgmentLinks = { cites: CitesRow[]; citedBy: CitedByInfo | null };

/** The citations in a judgment, both ways, for the links in its text and the cards beside it. Null until the lists arrive. */
export function useCitationLinks(judgmentId: string, citation: string | undefined, body: string[]): JudgmentLinks | null {
  const [index, setIndex] = useState<CitedIndex | null>(null);
  const [caseLinks, setCaseLinks] = useState<CaseLinks | undefined>();

  useEffect(() => {
    let live = true;
    void loadCitedPrecedents()
      .then((x) => live && setIndex(x))
      .catch(() => {});
    void loadCaseLinks()
      .then((x) => live && setCaseLinks(x))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return useMemo(() => (index ? citationLinks(index, judgmentId, citation, body, caseLinks) : null), [index, judgmentId, citation, body, caseLinks]);
}

/** Sidebar cards: "Cited in" (judgments here that cite this one) and "Cases this judgment cites". */
export function CitationLinks({ links: { cites, citedBy } }: { links: JudgmentLinks }) {
  const [more, setMore] = useState(false);
  const shownCites = more ? cites : cites.slice(0, SHOW);
  const citing = citedBy ? citedBy.ids.slice(0, 8) : [];
  // Case names for the links below, from the lists of those courts only.
  const { rows: titles } = useJudgmentRows([...citing, ...shownCites.flatMap((c) => (c.ourId && !c.title ? [c.ourId] : []))]);

  return (
    <>
      {citedBy && citedBy.count > 0 && (
        <Card>
          <h2 className="mb-1 text-lg font-semibold">Cited in</h2>
          <p className="mb-2 text-sm text-ink-soft">
            {citedBy.count.toLocaleString()} judgment{citedBy.count === 1 ? '' : 's'} in this library cite{citedBy.count === 1 ? 's' : ''} {citedBy.cite || 'this judgment'}.
          </p>
          <ul className="space-y-1.5 text-sm">
            {citing.map((id) => {
              const j = titles.get(id);
              return (
                <li key={id}>
                  <Link href={officialHref(id)} className="hover:text-bronze">
                    {j ? `${j.title}${j.date ? ` (${j.date.slice(0, 4)})` : ''}` : id} →
                  </Link>
                </li>
              );
            })}
          </ul>
          {citedBy.cite && (
            <Link href={citedHref(citedBy.cite)} className="mt-2 inline-block text-sm text-bronze hover:underline">
              See all and how they treated it →
            </Link>
          )}
        </Card>
      )}
      {cites.length > 0 && (
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Cases this judgment cites ({cites.length})</h2>
          <ul className="space-y-1.5 text-sm">
            {shownCites.map((c) => (
              <li key={c.cite}>
                {c.ourId ? (
                  <Link href={officialHref(c.ourId)} className="font-medium hover:text-bronze">
                    {c.cite}
                  </Link>
                ) : c.count > 0 ? (
                  <Link href={citedHref(c.cite)} className="hover:text-bronze">
                    {c.cite}
                  </Link>
                ) : (
                  <span>{c.cite}</span>
                )}
                {(c.title ?? (c.ourId ? titles.get(c.ourId)?.title : undefined)) && (
                  <span className="text-ink-soft"> — {c.title ?? titles.get(c.ourId!)?.title}</span>
                )}
                {c.ourId && <span className="ms-1 rounded bg-bronze/10 px-1 text-xs text-bronze">full text</span>}
              </li>
            ))}
          </ul>
          {cites.length > SHOW && (
            <button type="button" onClick={() => setMore(!more)} className="mt-2 text-sm text-bronze hover:underline">
              {more ? 'Show fewer' : `Show all ${cites.length}`}
            </button>
          )}
        </Card>
      )}
    </>
  );
}
