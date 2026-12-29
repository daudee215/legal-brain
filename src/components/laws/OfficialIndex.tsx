'use client';

import { ExternalLink, FileText } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatDate } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { loadStatuteIndex, searchStatuteIndex, type IndexedStatute, type IndexSource, type StatuteIndex } from '../../lib/statuteIndex';
import type { Jurisdiction } from '../../types';
import { blendResults } from '../../lib/semantic/vectors';
import { MeaningBadge, useSmartCached, useSmartHits } from '../search/SmartSearch';
import { Badge, btn, EmptyState, inputCls } from '../ui';
import { Loading } from '../ui/Loading';

const PAGE = 50;
const KINDS = ['Act', 'Ordinance', 'Order', 'Regulation', 'Rules', 'Code'];
const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;
const fmt = (n: number) => n.toLocaleString('en-US');
const host = (url: string) => new URL(url).hostname.replace(/^www\./, '');

function SourceLine({ s }: { s: IndexSource }) {
  const { t } = useLang();
  const site = (
    <a href={s.site} {...ext} className="font-medium text-bronze underline underline-offset-2">
      {host(s.site)}
    </a>
  );
  if (s.status !== 'ok' && s.count === 0) {
    const [before, after] = t('laws.sourceDown', { name: s.name, site: '\u0000' }).split('\u0000');
    return (
      <li className="font-medium text-ink">
        {before}
        {site}
        {after}
      </li>
    );
  }
  if (s.status !== 'ok') return <li>{t('laws.sourceStale', { name: s.name, n: fmt(s.count), date: s.updatedAt ? formatDate(s.updatedAt) : '—' })}</li>;
  return <li>{t('laws.sourceCount', { name: s.name, n: fmt(s.count), date: s.updatedAt ? formatDate(s.updatedAt) : '—' })}</li>;
}

function LawRow({ l, meaning = false }: { l: IndexedStatute; meaning?: boolean }) {
  const { t } = useLang();
  const site = host(l.url);
  return (
    <li className="border-b border-line py-3 last:border-b-0">
      <p className="font-serif text-base font-semibold leading-snug">{l.title}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
        <Badge tone="bronze">{l.province}</Badge>
        <Badge>{t(`laws.kind.${l.kind}`, undefined, l.kind)}</Badge>
        {l.repealed && <Badge tone="danger">{t('laws.repealed')}</Badge>}
        {meaning && <MeaningBadge />}
        {l.no && <span>{l.no}</span>}
        {l.date && <span>· {t('laws.promulgated', { date: formatDate(l.date) })}</span>}
        {l.dept && <span className="hidden sm:inline">· {l.dept}</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-3 text-sm">
        <a href={l.url} {...ext} aria-label={t('laws.officialPageAria', { title: l.title, site })} className="inline-flex items-center gap-1 font-medium text-bronze hover:underline">
          {t('laws.officialPage')} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
        {l.pdf && (
          <a href={l.pdf} {...ext} aria-label={t('laws.pdfAria', { title: l.title })} className="inline-flex items-center gap-1 font-medium text-bronze hover:underline">
            <FileText className="h-3.5 w-3.5" aria-hidden /> {t('laws.pdf')}
          </a>
        )}
      </div>
    </li>
  );
}

/**
 * Every law listed on the official code websites, filtered by the Laws page's search box and province,
 * linking to the law's own official page (and PDF where known). With `smart` on, ranked by meaning.
 */
export function OfficialIndex({ query, jurisdiction, smart = false, onSearching }: { query: string; jurisdiction: Jurisdiction | ''; smart?: boolean; onSearching?: (busy: boolean) => void }) {
  const { t } = useLang();
  const [idx, setIdx] = useState<StatuteIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [kind, setKind] = useState('');
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    let live = true;
    setFailed(false);
    loadStatuteIndex()
      .then((i) => live && setIdx(i))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [attempt]);
  const tryAgain = (
    <button type="button" className={btn.ghost} onClick={() => setAttempt((n) => n + 1)}>
      {t('laws.tryAgain')}
    </button>
  );
  useEffect(() => setShown(PAGE), [query, jurisdiction, kind]);

  // Islamabad laws are federal laws on the Pakistan Code
  const province = jurisdiction === 'ICT' ? 'Federal' : jurisdiction;
  const keywordRows = useMemo(() => {
    if (!idx) return [];
    const found = searchStatuteIndex(idx.laws, query, province);
    return kind ? found.filter((l) => l.kind === kind) : found;
  }, [idx, query, province, kind]);
  // Smart search: ranked by meaning, blended with the keyword matches. Off, but with the model already on this
  // device, a search with almost no keyword matches gets a few laws close in meaning added at the end.
  const smartCached = useSmartCached();
  const auto = !smart && smartCached && keywordRows.length < 3;
  // the whole ranking, so the province and type filters below still leave the closest laws among those left
  const { hits, searching } = useSmartHits('statutes', query, smart ? 'on' : auto ? 'auto' : 'off', Infinity);
  useEffect(() => onSearching?.(searching), [searching, onSearching]);
  const { rows, onlyMeaning } = useMemo(() => {
    if (!idx || !hits) return { rows: keywordRows, onlyMeaning: new Set<string>() };
    const byId = new Map(idx.laws.filter((l) => (!province || l.province === province) && (!kind || l.kind === kind)).map((l) => [l.id, l] as const));
    const byMeaning = hits.filter((h) => byId.has(h.id)).slice(0, 60).map((h) => h.id);
    const byWords = new Set(keywordRows.map((l) => l.id));
    const only = new Set(byMeaning.filter((id) => !byWords.has(id)));
    if (!smart) return { rows: [...keywordRows, ...byMeaning.filter((id) => only.has(id)).slice(0, 10).map((id) => byId.get(id)!)], onlyMeaning: only };
    const order = blendResults(byMeaning, keywordRows.map((l) => l.id), 60);
    return { rows: order.map((id) => byId.get(id)!), onlyMeaning: only };
  }, [idx, hits, keywordRows, province, kind, smart]);
  const sources = idx ? idx.sources.filter((s) => !province || s.province === province) : [];
  const lost = sources.filter((s) => idx?.failed.includes(s.id));
  const total = idx ? (province ? idx.laws.filter((l) => l.province === province).length : idx.laws.length) : 0;

  return (
    <section aria-labelledby="official-index-title" className="mt-10">
      <h2 id="official-index-title" className="text-xl font-semibold tracking-tight">
        {t('laws.indexTitle')}
        {idx ? <span className="text-base font-normal text-ink-soft"> ({fmt(total)})</span> : null}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">{t('laws.indexNote')}</p>
      {failed ? (
        <div className="mt-4">
          <EmptyState title={t('laws.loadFailedTitle')} body={t('laws.loadFailedBody')} action={tryAgain} />
        </div>
      ) : !idx ? (
        <Loading label={t('laws.loading')} />
      ) : (
        <>
          <ul aria-label={t('laws.sourcesAria')} className="mt-3 space-y-0.5 text-xs text-ink-soft">
            {jurisdiction === 'ICT' && <li>{t('laws.ictNote')}</li>}
            {sources
              .filter((s) => !lost.includes(s))
              .map((s) => (
                <SourceLine key={s.id} s={s} />
              ))}
          </ul>
          {lost.length > 0 && (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <p>{t('laws.sourceFailed', { names: lost.map((s) => s.name).join(', ') })}</p>
              {tryAgain}
            </div>
          )}
          <div className="mb-2 mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-ink-soft" aria-live="polite">
              {rows.length === 1 ? t('laws.countOne') : t('laws.count', { n: fmt(rows.length) })}
            </p>
            <select className={`${inputCls.replace('w-full ', '')} w-full sm:w-48`} aria-label={t('laws.kindAria')} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">{t('laws.allKinds')}</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`laws.kind.${k}`)}
                </option>
              ))}
            </select>
          </div>
          {rows.length === 0 ? (
            <EmptyState title={t('laws.emptyTitle')} body={t('laws.emptyBody')} />
          ) : (
            <>
              <ul aria-label={t('laws.listAria')} className="rounded-2xl border border-line bg-paper px-5">
                {rows.slice(0, shown).map((l) => (
                  <LawRow key={l.id} l={l} meaning={onlyMeaning.has(l.id)} />
                ))}
              </ul>
              {rows.length > shown && (
                <div className="mt-6 text-center">
                  <button className={btn.ghost} onClick={() => setShown((n) => n + PAGE)}>
                    {t('laws.showMore', { n: fmt(rows.length - shown) })}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
