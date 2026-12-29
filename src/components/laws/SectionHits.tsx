'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { FULL_TEXT_IDS, lawShort, lawsToLoad, loadFullLaw, searchSections, sectionLabel, type FullLaw } from '../../lib/keySections';
import { useLang } from '../../lib/i18n';
import { btn, Card } from '../ui';

/** Wait for a pause in the typing before downloading, so "ppc 302" does not fetch every law at "pp". */
const TYPING_MS = 400;
/** While laws arrive, search again at most this often. */
const ARRIVING_MS = 500;

/**
 * Sections of the key statutes' full text that match what was typed, each linking straight to the section.
 * `onCount` gets null while nothing is found but the search is not complete (laws still loading, or not loaded).
 */
export function SectionHits({ query, lawIds, onCount }: { query: string; lawIds: string[]; onCount?: (n: number | null) => void }) {
  const { t } = useLang();
  const [laws, setLaws] = useState<Record<string, FullLaw>>({});
  const [failed, setFailed] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);
  const wanted = query.trim().length >= 2;

  // Only the laws the search names, or all but the tax laws, which load only once named ("income tax 114").
  const need = wanted
    ? lawsToLoad(query)
        .filter((id) => lawIds.includes(id))
        .join(',')
    : '';
  useEffect(() => {
    setFailed([]);
    if (!need) return;
    let live = true;
    let arrived: FullLaw[] = [];
    let lost: string[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      timer = undefined;
      if (!live) return;
      const [a, l] = [arrived, lost];
      [arrived, lost] = [[], []];
      setLaws((have) => ({ ...have, ...Object.fromEntries(a.map((x) => [x.id, x])) }));
      if (l.length) setFailed((f) => [...f, ...l]);
    };
    const start = setTimeout(() => {
      const ids = need.split(',');
      let left = ids.length;
      for (const id of ids)
        void loadFullLaw(id)
          .then(
            (l) => void arrived.push(l),
            () => void lost.push(id),
          )
          .then(() => {
            left -= 1;
            if (left === 0) {
              clearTimeout(timer);
              show();
            } else timer ??= setTimeout(show, ARRIVING_MS);
          });
    }, TYPING_MS);
    return () => {
      live = false;
      clearTimeout(start);
      clearTimeout(timer);
    };
  }, [need, attempt]);

  const hits = useMemo(
    () =>
      wanted
        ? searchSections(
            // always in this order (Constitution, CrPC, PPC and CPC first), whichever file arrived first
            FULL_TEXT_IDS.filter((id) => laws[id] && lawIds.includes(id)).map((id) => laws[id]),
            query,
          )
        : [],
    [laws, wanted, query, lawIds],
  );
  const missing = need ? need.split(',').filter((id) => !laws[id]) : [];
  const lost = missing.filter((id) => failed.includes(id));
  const busy = missing.length > lost.length;

  const count = hits.length || !missing.length ? hits.length : null;
  useEffect(() => onCount?.(count), [count, onCount]);

  if (hits.length === 0 && !missing.length) return null;
  return (
    <section className="mb-8" aria-label={t('laws.sectionsTitle')}>
      {hits.length > 0 && <h2 className="mb-3 text-xl font-semibold tracking-tight">{t('laws.sectionsTitle')}</h2>}
      {busy && (
        <p role="status" className="mb-3 text-sm text-ink-soft">
          {t('laws.sectionsBusy')}
        </p>
      )}
      {!busy && lost.length > 0 && (
        <div role="alert" className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <p>{lost.length > 5 ? t('laws.sectionsFailedMany', { n: lost.length }) : t('laws.sectionsFailed', { names: lost.map(lawShort).join(', ') })}</p>
          <button type="button" className={btn.ghost} onClick={() => setAttempt((n) => n + 1)}>
            {t('laws.tryAgain')}
          </button>
        </div>
      )}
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
