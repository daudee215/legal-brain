'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { loadOfficialJudgments, officialHref, type OfficialJudgment } from '../../lib/caselaw';
import { citationLinks } from '../../lib/citationLinks';
import { citedHref, loadCaseLinks, loadCitedPrecedents, type CaseLinks, type CitedIndex } from '../../lib/precedents';
import { Card } from '../ui';

const SHOW = 12;

/** Sidebar cards: "Cited in" (judgments here that cite this one) and "Cases this judgment cites". */
export function CitationLinks({ judgmentId, citation, body }: { judgmentId: string; citation?: string; body: string[] }) {
  const [index, setIndex] = useState<CitedIndex | null>(null);
  const [caseLinks, setCaseLinks] = useState<CaseLinks | undefined>();
  const [all, setAll] = useState<OfficialJudgment[]>([]);
  const [more, setMore] = useState(false);

  useEffect(() => {
    let live = true;
    void loadCitedPrecedents()
      .then((x) => live && setIndex(x))
      .catch(() => {});
    void loadCaseLinks()
      .then((x) => live && setCaseLinks(x))
      .catch(() => {});
    void loadOfficialJudgments()
      .then((x) => live && setAll(x))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const links = useMemo(() => (index ? citationLinks(index, judgmentId, citation, body, caseLinks) : null), [index, judgmentId, citation, body, caseLinks]);
  const titles = useMemo(() => new Map(all.map((j) => [j.id, j])), [all]);
  if (!links) return null;
  const { cites, citedBy } = links;
  const shownCites = more ? cites : cites.slice(0, SHOW);

  return (
    <>
      {citedBy && citedBy.count > 0 && (
        <Card>
          <h2 className="mb-1 text-lg font-semibold">Cited in</h2>
          <p className="mb-2 text-sm text-ink-soft">
            {citedBy.count.toLocaleString()} judgment{citedBy.count === 1 ? '' : 's'} in this library cite{citedBy.count === 1 ? 's' : ''} {citedBy.cite || 'this judgment'}.
          </p>
          <ul className="space-y-1.5 text-sm">
            {citedBy.ids.slice(0, 8).map((id) => {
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
