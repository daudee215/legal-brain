'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { lawsToLoad, loadFullLaws, searchSections, sectionLabel, type FullLaw } from '../../lib/keySections';
import { useLang } from '../../lib/i18n';
import { Card } from '../ui';

/** Sections of the key statutes' full text that match what was typed, each linking straight to the section. */
export function SectionHits({ query, lawIds, onCount }: { query: string; lawIds: string[]; onCount?: (n: number) => void }) {
  const { t } = useLang();
  const [laws, setLaws] = useState<FullLaw[] | null>(null);
  const wanted = query.trim().length >= 2;

  // The tax laws load only once the search names one ("income tax 114").
  const need = wanted ? lawsToLoad(query).join(',') : '';
  useEffect(() => {
    if (!need) return;
    let live = true;
    void loadFullLaws(need.split(',')).then((l) => live && setLaws(l));
    return () => {
      live = false;
    };
  }, [need]);

  const hits = useMemo(
    () =>
      laws && wanted
        ? searchSections(
            laws.filter((l) => lawIds.includes(l.id)),
            query,
          )
        : [],
    [laws, wanted, query, lawIds],
  );

  const shown = wanted ? hits.length : 0;
  useEffect(() => onCount?.(shown), [shown, onCount]);

  if (shown === 0) return null;
  return (
    <section className="mb-8" aria-label={t('laws.sectionsTitle')}>
      <h2 className="mb-3 text-xl font-semibold tracking-tight">{t('laws.sectionsTitle')}</h2>
      <ul className="space-y-2">
        {hits.map((h) => (
          <li key={`${h.lawId}#${h.no}`}>
            <Link href={`/app/laws/${h.lawId}/#s-${encodeURIComponent(h.no)}`} className="group block">
              <Card className="transition-colors group-hover:border-bronze">
                <p className="font-semibold">
                  <span className="text-bronze">
                    {h.short} {sectionLabel(h.lawId, h.no)}
                  </span>{' '}
                  — {h.title}
                </p>
                {h.snippet && <p className="mt-1 text-sm text-ink-soft">{h.snippet}</p>}
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
