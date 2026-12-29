'use client';

import { ArrowLeft, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FullStatute, loadFullStatute } from '../../../../components/laws/FullStatute';
import { SummaryNotice } from '../../../../components/laws/SummaryNotice';
import { Badge, btn, Card, EmptyState } from '../../../../components/ui';
import { Loading } from '../../../../components/ui/Loading';
import { loadOfficialJudgments, officialHref, type OfficialJudgment } from '../../../../lib/caselaw';
import { formatDate } from '../../../../lib/dates';
import { useLang } from '../../../../lib/i18n';
import { getStatute } from '../../../../lib/repo';
import { findOfficialEntry, loadStatuteIndex, type IndexedStatute } from '../../../../lib/statuteIndex';
import { useData } from '../../../../lib/useData';

export function StatuteDetail({ id }: { id: string }) {
  const { t, lang } = useLang();
  const [attempt, setAttempt] = useState(0);
  const data = useData(async () => {
    const s = await getStatute(id);
    if (!s) return { s: undefined } as const;
    return { s, full: await loadFullStatute(s.id) };
  }, [id, attempt]);
  /** this law's own page on the official code, when the index has it */
  const [entry, setEntry] = useState<IndexedStatute | undefined>();
  const [sc, setSc] = useState<OfficialJudgment[]>([]);
  const law = data?.s;
  // The law's text comes first. The official link and the citing judgments (every court's list, about 5 MB) fill in after it.
  useEffect(() => {
    if (!law) return;
    let live = true;
    loadStatuteIndex()
      .then((index) => live && setEntry(findOfficialEntry(index.laws, law)))
      .catch(() => {});
    loadOfficialJudgments()
      .then((all) => live && setSc(all.filter((j) => j.statutesCited.includes(law.id))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [law]);
  if (!data) return <Loading />;
  if (!data.s) return <EmptyState title="Law not found" />;
  const { s, full } = data;

  return (
    <div className="space-y-6">
      <Link href="/app/laws/" className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden /> {lang === 'ur' ? 'تمام قوانین' : 'All laws'}
      </Link>
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Badge tone="bronze">{s.jurisdiction}</Badge>
          <Badge>{s.category}</Badge>
        </div>
        <h1 className="text-3xl font-bold">
          {s.title}, {s.year}
        </h1>
        <div className="mt-2 flex flex-wrap gap-4 text-sm">
          <a href={entry?.url ?? s.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-bronze hover:underline">
            Official source <ExternalLink className="h-3.5 w-3.5" />
          </a>
          {entry?.pdf && (
            <a
              href={entry.pdf}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('laws.pdfAria', { title: entry.title })}
              className="inline-flex items-center gap-1 text-bronze hover:underline"
            >
              {t('laws.pdf')} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          )}
        </div>
      </div>
      {full ? (
        <FullStatute data={full} constitutional={s.category === 'Constitutional'} />
      ) : (
        <>
          {/* every law here has its full text, so none means it did not arrive */}
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            <p>{t('laws.textFailed')}</p>
            <button type="button" className={btn.ghost} onClick={() => setAttempt((n) => n + 1)}>
              {t('laws.tryAgain')}
            </button>
          </div>
          {s.sections.length > 0 && <SummaryNotice jurisdiction={s.jurisdiction} />}
        </>
      )}
      <div className={full ? 'space-y-4' : 'grid grid-cols-1 gap-6 lg:grid-cols-[220px_1fr]'}>
        {!full && (
          <nav aria-label="Sections" className="hidden lg:block">
            <ul className="sticky top-24 space-y-1 text-sm">
              {s.sections.map((x) => (
                <li key={x.no}>
                  <a href={`#s-${x.no}`} className="block rounded px-2 py-1 text-ink-soft hover:bg-line/50 hover:text-ink">
                    {/^\d/.test(x.no) ? 'S. ' : ''}
                    {x.no}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="space-y-4">
          {!full &&
            s.sections.map((x) => (
              <Card key={x.no}>
                <article id={`s-${x.no}`} className="scroll-mt-24">
                  <h2 className="text-lg font-semibold">
                    <span className="text-bronze">
                      {/^\d/.test(x.no) ? (s.category === 'Constitutional' ? 'Art. ' : 'S. ') : ''}
                      {x.no}
                    </span>{' '}
                    — {x.heading}
                  </h2>
                  <p className="mt-2 font-reading text-[1.02rem] leading-relaxed">{x.text}</p>
                </article>
              </Card>
            ))}
          {sc.length > 0 && (
            <Card>
              <h2 className="mb-1 text-lg font-semibold">Judgments citing this law</h2>
              <p className="mb-3 text-xs text-ink-soft">
                Latest {Math.min(5, sc.length)} of {sc.length.toLocaleString()}
              </p>
              <ul className="space-y-2 text-sm">
                {sc.slice(0, 5).map((j) => (
                  <li key={j.id}>
                    <Link href={officialHref(j.id)} className="hover:text-bronze">
                      {j.title}
                    </Link>
                    {j.date && <span className="text-ink-soft"> · {j.dateKnown ? formatDate(j.date) : j.date.slice(0, 4)}</span>}
                  </li>
                ))}
              </ul>
              {sc.length > 5 && (
                <Link href={`/app/case-law/?law=${s.id}`} className="mt-3 inline-block text-sm font-medium text-bronze hover:underline">
                  See all {sc.length.toLocaleString()} →
                </Link>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
