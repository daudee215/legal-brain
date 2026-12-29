'use client';

import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Badge, btn, Card, EmptyState, inputCls, PageHeader } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { citeHref, citeLabel } from '../../../lib/keySections';
import { COURT_LISTS, courtListName, LIBRARY_COURTS, libraryCourt, officialHref, type LibraryCourtId, type OfficialJudgment } from '../../../lib/caselaw';
import { formatDate } from '../../../lib/dates';
import { snapshot, type Snapshot } from '../../../lib/repo';
import { cachedSearch } from '../../../lib/search';
import { useData } from '../../../lib/useData';
import { usePersonal } from '../../../lib/personal';
import { BookmarkButton } from '../../../components/caselaw/BookmarkButton';
import { useCourtLists } from '../../../components/caselaw/useJudgmentLists';
import { MeaningBadge, SmartSearchToggle, useSmartCached, useSmartHits, useSmartPref } from '../../../components/search/SmartSearch';
import { useLang } from '../../../lib/i18n';
import { cancelSmartSearch, smartMeta } from '../../../lib/semantic/client';
import { blendResults } from '../../../lib/semantic/vectors';
import { queryWords, searchFullText, type FullTextResult } from '../../../lib/fulltext';
import type { Judgment } from '../../../types';

const PAGE = 25;
type Source = 'all' | LibraryCourtId | 'saved';
const SOURCES: Source[] = ['all', ...LIBRARY_COURTS.map((court) => court.id), 'saved'];

function readParams() {
  try {
    const p = new URLSearchParams(window.location.search);
    return { q: p.get('q') || '', law: p.get('law') || '', section: p.get('section') || '', subject: p.get('subject') || '', source: (SOURCES.find((x) => x === p.get('source')) ?? 'all') as Source };
  } catch {
    return { q: '', law: '', section: '', subject: '', source: 'all' as Source };
  }
}

type Row = Judgment & Partial<Pick<OfficialJudgment, 'dateKnown' | 'citation' | 'outcome' | 'sections' | 'seat' | 'reported' | 'courtSummary' | 'sourceName'>>;

const searchJudgments = cachedSearch<OfficialJudgment>((j) => [j.title, j.caseNo, j.summary, j.citation ?? '', j.seat ?? '', j.outcome ?? '', ...j.tags, ...j.judges]);

/** A filter's choices, always with the one in use, even when this court has none of it: the box must show what is filtering the list. */
const withActive = (options: [string, number][], active: string): [string, number][] =>
  active && !options.some(([v]) => v === active) ? [...options, [active, 0]] : options;

/** "bail ×51 · 497 ×10": how often each searched word comes up in the judgment's text. */
function InText({ counts }: { counts: Record<string, number> }) {
  const { t } = useLang();
  return (
    <span className="rounded bg-bronze/10 px-1.5 py-0.5 text-[11px] text-ink">
      {t('jl.inText')}{' '}
      {Object.entries(counts)
        .map(([w, n]) => `${w} ×${n}`)
        .join(' · ')}
    </span>
  );
}

function JudgmentCard({ j, court, href, meaning = false, counts }: { j: Row; court?: string; href: string; meaning?: boolean; counts?: Record<string, number> }) {
  const dateKnown = j.dateKnown ?? true;
  const { t: tr } = useLang();
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <Badge tone="ink">{court}</Badge>
        {j.caseNo && j.caseNo.toLowerCase() !== j.title.toLowerCase() && <span>{j.caseNo}</span>}
        {j.date && (
          <>
            <span aria-hidden>·</span>
            <span>{dateKnown ? formatDate(j.date) : j.date.slice(0, 4)}</span>
          </>
        )}
        {j.citation && (
          <>
            <span aria-hidden>·</span>
            <span className="font-medium text-ink">{j.citation}</span>
          </>
        )}
        {j.seat && <span>({j.seat})</span>}
        {j.sourceName && <Badge tone="ink">{j.sourceName}</Badge>}
        {meaning && <MeaningBadge />}
        {counts && <InText counts={counts} />}
      </div>
      <div className="mt-2 flex items-start justify-between gap-3">
        <Link href={href} className="block font-serif text-lg font-semibold hover:text-bronze">
          {j.title}
        </Link>
        <BookmarkButton id={j.id} title={j.title} />
      </div>
      {j.judges.length > 0 && <p className="mt-0.5 text-xs text-ink-soft">{j.judges.join(', ')}</p>}
      <p className="mt-2 font-reading text-sm text-ink-soft">{j.summary}</p>
      {j.outcome && (
        <p className="mt-2 text-xs text-ink-soft">
          {tr('jl.result')} <span className="font-medium text-ink">{tr(`jl.o.${j.outcome}`, undefined, j.outcome)}</span> · {tr('jl.resultHint')}
        </p>
      )}
      {j.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {j.tags.map((t) => (
            <Badge key={t} tone="bronze">
              {t}
            </Badge>
          ))}
        </div>
      )}
    </Card>
  );
}

function CaseLawPageBody({ db }: { db: Snapshot }) {
  const [source, setSource] = useState<Source>('all');
  const { all: official, loaded, failed, retry } = useCourtLists(source === 'all' || source === 'saved' ? null : source);
  /** what is in the search box, and what is being searched: the search follows once the typing pauses */
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [year, setYear] = useState('');
  const [subject, setSubject] = useState('');
  const [law, setLaw] = useState('');
  const [result, setResult] = useState('');
  const [section, setSection] = useState('');
  const [shown, setShown] = useState(PAGE);
  const { bookmarks } = usePersonal();
  const { t } = useLang();
  const [smartOn, setSmartOn] = useSmartPref();
  const smartCached = useSmartCached();
  const [ft, setFt] = useState<{ q: string; r: FullTextResult } | null>(null);
  const [ftBusy, setFtBusy] = useState(false);
  /** how many judgments Smart search knows; its index is rebuilt apart from the library, so it can lag behind */
  const [indexed, setIndexed] = useState(0);
  useEffect(() => {
    if (smartOn) void smartMeta().then((m) => setIndexed(m?.sets.caselaw.count ?? 0));
  }, [smartOn]);

  useEffect(() => {
    const p = readParams();
    setTyped(p.q);
    setQ(p.q);
    setLaw(p.law);
    setSection(p.section);
    setSubject(p.subject);
    setSource(p.source);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setQ(typed), 150);
    return () => clearTimeout(timer);
  }, [typed]);

  // A fresh search starts from the top of the list again.
  useEffect(() => setShown(PAGE), [q, year, subject, law, section, result, source]);

  // The lists behind this tab that are still on their way, or that failed. A court's judgments are in its own list and
  // in the Pakistan Case Law one.
  const needed = COURT_LISTS.filter((l) => source === 'all' || source === 'saved' || l === source || l === 'pakistancaselaw');
  const missing = needed.filter((l) => failed.includes(l));
  const pending = needed.filter((l) => !loaded[l] && !failed.includes(l));
  const complete = COURT_LISTS.every((l) => loaded[l]);
  const notIndexed = smartOn && complete && indexed ? official.length - indexed : 0;

  const list = useMemo<OfficialJudgment[]>(
    () => (source === 'saved' ? official.filter((j) => bookmarks.includes(j.id)) : source === 'all' ? official : official.filter((j) => j.courtId === source)),
    [source, official, bookmarks],
  );
  const counts = useMemo(() => {
    const n = new Map<string, number>();
    official.forEach((j) => n.set(j.courtId, (n.get(j.courtId) || 0) + 1));
    return n;
  }, [official]);
  const years = useMemo(() => [...new Set([...list.map((j) => j.date.slice(0, 4)), year].filter(Boolean))].sort().reverse(), [list, year]);
  const subjects = useMemo(() => {
    const n = new Map<string, number>();
    list.forEach((j) => j.tags.forEach((t) => n.set(t, (n.get(t) || 0) + 1)));
    return withActive([...n.entries()].filter(([t, c]) => c >= 3 || t === subject).sort((a, b) => b[1] - a[1]), subject);
  }, [list, subject]);
  const results = useMemo(() => {
    const n = new Map<string, number>();
    list.forEach((j) => j.outcome && n.set(j.outcome, (n.get(j.outcome) || 0) + 1));
    return withActive([...n.entries()].sort((a, b) => b[1] - a[1]), result);
  }, [list, result]);
  const filtered = useMemo(
    () => list.filter((j) => (!year || j.date.startsWith(year)) && (!subject || j.tags.includes(subject)) && (!law || j.statutesCited.includes(law)) && (!section || !!j.sections?.includes(section)) && (!result || j.outcome === result)),
    [year, subject, law, section, result, list],
  );
  const keywordRows = useMemo(() => searchJudgments(filtered, q), [q, filtered]);
  // Smart search ranks by meaning (blended with the keyword matches). When it is off but the model is already on
  // this device, a search with almost no keyword matches also gets a few results close in meaning.
  const auto = !smartOn && smartCached && keywordRows.length < 3;
  // the whole ranking, so the court, year and other filters below still leave the closest judgments among those left
  const { hits, searching } = useSmartHits('caselaw', q, smartOn ? 'on' : auto ? 'auto' : 'off', Infinity);
  const smart = useMemo(() => {
    if (!hits) return null;
    const byId = new Map(filtered.map((j) => [j.id, j] as const));
    const byMeaning = hits.filter((h) => byId.has(h.id)).slice(0, 50).map((h) => h.id);
    const byWords = new Set(keywordRows.map((j) => j.id));
    const onlyMeaning = new Set(byMeaning.filter((id) => !byWords.has(id)));
    if (!smartOn) return { rows: null, extra: byMeaning.filter((id) => onlyMeaning.has(id)).slice(0, 10).map((id) => byId.get(id)!), onlyMeaning };
    const order = blendResults(byMeaning, keywordRows.map((j) => j.id), 50);
    return { rows: order.map((id) => byId.get(id)!), extra: [], onlyMeaning };
  }, [hits, filtered, keywordRows, smartOn]);
  // Search inside the judgments' text too (public/search/fulltext): a few small index files per search.
  const hasWords = queryWords(q).length > 0;
  const anyLoaded = official.length > 0;
  useEffect(() => {
    if (!anyLoaded || !hasWords) {
      setFt(null);
      setFtBusy(false);
      return;
    }
    let live = true;
    setFtBusy(true);
    const timer = setTimeout(() => {
      searchFullText(q, { allow: new Set(filtered.map((j) => j.id)) })
        .then((r) => live && setFt({ q, r }))
        .catch(() => live && setFt(null)) // offline or index missing: titles and summaries still search
        .finally(() => live && setFtBusy(false));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, hasWords, filtered, anyLoaded]);
  const text = ft && ft.q === q ? ft.r : null;
  const textCounts = useMemo(() => new Map((text?.hits ?? []).map((h) => [h.id, h.counts] as const)), [text]);
  const base: Row[] = smart?.rows ?? keywordRows;
  const textOnly = useMemo<Row[]>(() => {
    if (!text) return [];
    const byId = new Map(filtered.map((j) => [j.id, j] as const));
    const inBase = new Set(base.map((j) => j.id));
    return text.hits.filter((h) => !inBase.has(h.id) && byId.has(h.id)).map((h) => byId.get(h.id)!);
  }, [text, filtered, base]);
  const rows: Row[] = textOnly.length ? [...base, ...textOnly] : base;
  const hrefOf = (id: string) => officialHref(id, textCounts.has(id) ? text?.rarest : undefined);
  const extra: Row[] = smart?.extra ?? [];
  const lawName = law ? db.statutes.find((s) => s.id === law)?.title : '';
  const courtName = (id: string) => db.courts.find((c) => c.id === id)?.shortName ?? id.toUpperCase();
  const fmt = (n: number) => n.toLocaleString('en-US');
  const tabCls = (on: boolean) => `shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm sm:px-4 font-semibold transition ${on ? 'bg-night text-ivory' : 'text-ink hover:bg-line/50'}`;

  return (
    <>
      <PageHeader
        title={t('jl.title')}
        subtitle={complete ? t('jl.subtitleN', { n: fmt(official.length) }) : t('jl.subtitle')}
      />
      <div role="tablist" aria-label={t('jl.tabs')} className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto border-b border-line px-4 pb-3 sm:mx-0 sm:flex-wrap sm:gap-2 sm:px-0">
        <button role="tab" aria-selected={source === 'all'} className={tabCls(source === 'all')} onClick={() => setSource('all')}>
          {t('jl.all')}
          {complete ? ` (${fmt(official.length)})` : ''}
        </button>
        {LIBRARY_COURTS.map((c) => (
          <button key={c.id} role="tab" aria-selected={source === c.id} className={tabCls(source === c.id)} onClick={() => setSource(c.id)}>
            {c.short}
            {loaded[c.id] && loaded.pakistancaselaw ? ` (${fmt(counts.get(c.id) ?? 0)})` : ''}
          </button>
        ))}
        <button role="tab" aria-selected={source === 'saved'} className={tabCls(source === 'saved')} onClick={() => setSource('saved')}>
          {t('jl.saved', { n: bookmarks.length })}
        </button>
      </div>
      <div className="mb-2 grid gap-3 sm:grid-cols-[1fr_180px_170px_110px]">
        <input
          className={inputCls}
          placeholder={t('jl.search')}
          aria-label={t('jl.searchAria')}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <select className={inputCls} aria-label={t('jl.subject')} value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option value="">{t('jl.allSubjects')}</option>
          {subjects.map(([t, c]) => (
            <option key={t} value={t}>
              {t} ({c})
            </option>
          ))}
        </select>
        <select className={inputCls} aria-label={t('jl.resultFilter')} title={t('jl.resultHint')} value={result} onChange={(e) => setResult(e.target.value)}>
          <option value="">{t('jl.anyResult')}</option>
          {results.map(([r, c]) => (
            <option key={r} value={r}>
              {t(`jl.o.${r}`, undefined, r)} ({c})
            </option>
          ))}
        </select>
        <select className={inputCls} aria-label={t('jl.year')} value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">{t('jl.anyYear')}</option>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </div>
      <SmartSearchToggle
        on={smartOn}
        onChange={(on) => {
          setSmartOn(on);
          if (!on) cancelSmartSearch();
        }}
        searching={searching}
      />
      {notIndexed > 0 && <p className="mb-3 text-xs text-ink-soft">{t('jl.smartGap', { n: fmt(notIndexed) })}</p>}
      {section && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {t('jl.citing')} <Badge tone="bronze">{citeLabel(section)}</Badge>
          <Link href={citeHref(section)} className="text-ink-soft underline hover:text-ink">
            {t('jl.readSection')}
          </Link>
          <button className="text-ink-soft underline hover:text-ink" onClick={() => setSection('')}>
            {t('jl.clear')}
          </button>
        </p>
      )}
      {lawName && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {t('jl.citing')} <Badge tone="bronze">{lawName}</Badge>
          <button className="text-ink-soft underline hover:text-ink" onClick={() => setLaw('')}>
            {t('jl.clear')}
          </button>
        </p>
      )}
      {pending.length > 0 && rows.length > 0 && (
        <p className="mb-3 text-sm text-ink-soft" role="status">
          {t('jl.stillLoading', { courts: pending.map(courtListName).join(', ') })}
        </p>
      )}
      {missing.length > 0 && rows.length > 0 && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm" role="alert">
          {t('jl.missingCourts', { courts: missing.map(courtListName).join(', ') })}
          <button className="text-bronze underline" onClick={retry}>
            {t('jl.tryAgain')}
          </button>
        </p>
      )}
      {rows.length === 0 && extra.length === 0 && pending.length > 0 ? (
        <Loading />
      ) : rows.length === 0 && extra.length === 0 && missing.length > 0 ? (
        <EmptyState
          title={t('jl.failTitle')}
          body={anyLoaded ? t('jl.missingCourts', { courts: missing.map(courtListName).join(', ') }) : t('jl.failBody')}
          action={
            <button className={btn.primary} onClick={retry}>
              {t('jl.tryAgain')}
            </button>
          }
        />
      ) : rows.length === 0 && extra.length === 0 && source === 'saved' && !q && !year && !subject && !law && !section && !result ? (
        <EmptyState title={t('jl.noSavedTitle')} body={t('jl.noSavedBody')} />
      ) : rows.length === 0 && extra.length === 0 && ftBusy ? (
        <Loading />
      ) : rows.length === 0 && extra.length === 0 ? (
        <EmptyState
          title={t('jl.noneTitle')}
          body={
            text?.missing.length
              ? t('jl.missing', { words: text.missing.join('”, “') })
              : t('jl.noneBody')
          }
        />
      ) : (
        <>
          <p className="mb-3 text-xs text-ink-soft" aria-live="polite">
            {rows.length === 1 ? t('jl.count1') : t('jl.countN', { n: rows.length.toLocaleString('en-US') })}
            {textOnly.length > 0 && t('jl.textOnly', { n: textOnly.length.toLocaleString('en-US') })}
            {ftBusy && t('jl.searching')}
            {text && text.common.length > 0 && t('jl.common', { words: text.common.join('”, “') })}
          </p>
          <div className="space-y-4">
            {rows.slice(0, shown).map((j) => (
              <JudgmentCard
                key={j.id}
                j={j}
                court={courtName(j.courtId)}
                href={hrefOf(j.id)}
                meaning={smart?.onlyMeaning.has(j.id)}
                counts={textCounts.get(j.id)}
              />
            ))}
          </div>
          {rows.length > shown && (
            <div className="mt-6 text-center">
              <button className={btn.ghost} onClick={() => setShown((n) => n + PAGE)}>
                {t('jl.more', { n: (rows.length - shown).toLocaleString('en-US') })}
              </button>
            </div>
          )}
          {extra.length > 0 && rows.length <= shown && (
            <section aria-labelledby="similar-by-meaning" className="mt-8">
              <h2 id="similar-by-meaning" className="text-lg font-semibold tracking-tight">
                {t('smart.similarTitle')}
              </h2>
              <p className="mb-3 text-xs text-ink-soft">{t('smart.similarNote')}</p>
              <div className="space-y-4">
                {extra.map((j) => (
                  <JudgmentCard key={j.id} j={j} court={courtName(j.courtId)} href={officialHref(j.id)} meaning />
                ))}
              </div>
            </section>
          )}
        </>
      )}
      <p className="mt-8 text-xs text-ink-soft">
        {t('jl.sources')}{' '}
        {LIBRARY_COURTS.map((c) => (
          <span key={c.id}>
            <a href={c.site} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline">
              {libraryCourt(c.id)?.name} <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
            {', '}
          </span>
        ))}
        {t('jl.and')}{' '}
        <a href="https://pakistancaselaw.com/search" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline">
          Pakistan Case Law <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
        {t('jl.sourcesNote')}
      </p>
    </>
  );
}

export default function CaseLawPage() {
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  return <CaseLawPageBody db={db} />;
}
