'use client';

import { ChevronDown, ListOrdered, Loader2, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { partNames, type DayFile, type IndexFile } from '../../lib/autoCauseList';
import { ownRows, type ListEntry } from '../../lib/causeList';
import { formatClock, formatDate, weekdayIn } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import type { Case, Court } from '../../types';
import { Badge, btn, Card, CardTitle, EmptyState, inputCls } from '../ui';

const files = new Map<string, DayFile>();
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9/]/g, '');

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(path, { cache: 'no-cache' });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

interface Group {
  key: string;
  courtRoom?: string;
  bench?: string;
  entries: ListEntry[];
}

function groupEntries(entries: ListEntry[]): Group[] {
  const map = new Map<string, Group>();
  for (const e of entries) {
    const key = `${e.courtRoom ?? ''}|${e.bench ?? ''}`;
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, courtRoom: e.courtRoom, bench: e.bench, entries: [] }));
    g.entries.push(e);
  }
  const roomNo = (g: Group) => (g.courtRoom && /^\d+$/.test(g.courtRoom) ? Number(g.courtRoom) : 9999);
  return [...map.values()].sort((a, b) => roomNo(a) - roomNo(b) || (a.bench ?? '').localeCompare(b.bench ?? ''));
}

function LoadError({ text, retry }: { text: string; retry: () => void }) {
  const { t } = useLang();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-danger">{text}</p>
      <button type="button" className={btn.ghost} onClick={retry}>
        <RefreshCw className="h-4 w-4" /> {t('cause.auto.tryAgain')}
      </button>
    </div>
  );
}

/** The whole published list for a court and day: grouped by court room, searchable, with the chamber's own cases marked. */
export function FullCauseList({ day, cases, courts }: { day: string; cases: Case[]; courts: Court[] }) {
  const { t, lang } = useLang();
  /** undefined = loading, null = could not be read. */
  const [index, setIndex] = useState<IndexFile | null | undefined>(undefined);
  const [tries, setTries] = useState(0);
  const [court, setCourt] = useState<string>('');
  const [date, setDate] = useState<string>('');
  const [file, setFile] = useState<DayFile | null | undefined>(undefined);
  const [q, setQ] = useState('');

  const loadIndex = useCallback(() => {
    setIndex(undefined);
    void getJson<IndexFile>('/cause-lists/index.json').then((ix) => setIndex(ix));
  }, []);
  useEffect(loadIndex, [loadIndex]);

  const available = useMemo(() => index?.files ?? [], [index]);
  const courtIds = useMemo(() => [...new Set(available.map((r) => r.court))], [available]);
  const dates = useMemo(() => available.filter((r) => r.court === court).map((r) => r.date).sort(), [available, court]);

  // Pick a court (one the chamber has cases in, if any) and the page's day when it is published.
  useEffect(() => {
    if (!courtIds.length || (court && courtIds.includes(court))) return;
    setCourt(courtIds.find((id) => cases.some((c) => c.courtId === id)) ?? courtIds[0]);
  }, [courtIds, court, cases]);
  useEffect(() => {
    if (!dates.length) return;
    setDate(dates.includes(day) ? day : (dates.find((d) => d >= day) ?? dates[dates.length - 1]));
  }, [dates, day]);

  useEffect(() => {
    const row = available.find((r) => r.court === court && r.date === date);
    if (!row) return;
    const key = `${row.path}@${row.fetchedAt}`;
    const hit = files.get(key);
    if (hit) return setFile(hit);
    setFile(undefined);
    let live = true;
    getJson<DayFile>(`/cause-lists/${row.path}`).then((f) => {
      if (f) files.set(key, f);
      if (live) setFile(f);
    });
    return () => {
      live = false;
    };
  }, [available, court, date, tries]);

  const mine = useMemo(() => ownRows(file?.entries ?? [], cases.filter((c) => c.courtId === file?.court)), [file, cases]);
  const isMine = (e: ListEntry) => mine.has(e);

  const entries = file?.entries ?? [];
  const needle = q.trim().toLowerCase();
  const squashedNeedle = squash(needle);
  const shown = needle
    ? entries.filter(
        (e) =>
          [e.caseNo, e.title, e.bench, e.stage, e.courtRoom && `court ${e.courtRoom}`].some((s) => s?.toLowerCase().includes(needle)) ||
          // case numbers: ignore dots and spaces, so "WP 16697" finds "W.P 16697/2026"
          (squashedNeedle.length > 2 && squash(e.caseNo).includes(squashedNeedle)),
      )
    : entries;
  const groups = groupEntries(shown);
  const courtName = (id: string) => courts.find((c) => c.id === id)?.name ?? id.toUpperCase();
  const mineCount = entries.filter(isMine).length;
  const when = (iso: string) => t('cause.full.fetched', { when: `${formatClock(iso)} · ${formatDate(iso)}` });
  /** No list at all because the courts' sites could not be read is not the same as none published. */
  const unread = !!index?.checks?.some((c) => c.result !== 'none');
  const dayName = (d: string) => `${weekdayIn(d, lang)}${lang === 'ur' ? '،' : ','} ${formatDate(d)}`;

  return (
    <section id="full-list" className="mt-8 scroll-mt-24">
      <Card>
        <CardTitle action={file?.fetchedAt ? <span className="text-xs text-ink-soft">{when(file.fetchedAt)}</span> : null}>
          <span className="inline-flex items-center gap-2">
            <ListOrdered className="h-5 w-5 text-bronze" /> {t('cause.full.title')}
          </span>
        </CardTitle>

        {index === undefined ? (
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin" /> {t('cause.full.loading')}
          </p>
        ) : index === null ? (
          <LoadError text={t('cause.full.failed')} retry={loadIndex} />
        ) : !courtIds.length ? (
          <EmptyState title={t(unread ? 'cause.full.unreadTitle' : 'cause.full.noneTitle')} body={t(unread ? 'cause.full.unreadBody' : 'cause.full.noneBody')} />
        ) : (
          <>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[auto_auto_1fr]">
              <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-paper p-1" role="group" aria-label={t('cause.full.court')}>
                {courtIds.map((id) => (
                  <button
                    key={id}
                    onClick={() => setCourt(id)}
                    aria-pressed={court === id}
                    className={`rounded-lg px-3 py-1.5 text-sm ${court === id ? 'bg-night text-ivory' : 'hover:bg-line/50'}`}
                  >
                    {courtName(id)}
                  </button>
                ))}
              </div>
              <select className={`${inputCls} w-auto`} value={date} onChange={(e) => setDate(e.target.value)} aria-label={t('cause.full.date')}>
                {dates.map((d) => (
                  <option key={d} value={d}>
                    {dayName(d)}
                  </option>
                ))}
              </select>
              <label className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden />
                <input
                  className={`${inputCls} ps-9`}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t('cause.full.search')}
                  aria-label={t('cause.full.searchAria')}
                />
              </label>
            </div>

            {file === undefined ? (
              <p className="flex items-center gap-2 text-sm text-ink-soft">
                <Loader2 className="h-4 w-4 animate-spin" /> {t('cause.full.loadingList')}
              </p>
            ) : file === null ? (
              <LoadError text={t('cause.full.failedList')} retry={() => setTries((n) => n + 1)} />
            ) : (
              <>
                {!!file.missing?.length && (
                  <p role="alert" className="mb-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
                    {t('cause.auto.partial', { parts: partNames(file.missing) })} {entries.some((e) => e.fetchedAt) && t('cause.auto.partialKept')}
                  </p>
                )}
                <p className="mb-3 text-sm text-ink-soft">
                  <bdi>{courtName(court)}</bdi> · {dayName(date)} ·{' '}
                  {needle ? t('cause.full.countOf', { n: shown.length, all: entries.length, b: groups.length }) : t('cause.full.count', { n: entries.length, b: groups.length })}
                  {mineCount > 0 && (
                    <>
                      {' '}
                      · <b className="text-bronze">{t('cause.full.yours', { n: mineCount })}</b>
                    </>
                  )}
                </p>
                {groups.length === 0 ? (
                  <EmptyState title={t('cause.full.noMatchTitle')} body={t('cause.full.noMatchBody')} />
                ) : (
                  <div className="space-y-2">
                    {groups.map((g) => {
                      const ownHere = g.entries.filter(isMine).length;
                      return (
                        <details key={g.key} open={!!needle || ownHere > 0} className="group rounded-xl border border-line bg-paper">
                          <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
                            <span className="grid h-9 min-w-9 shrink-0 place-items-center rounded-lg bg-night px-2 font-serif text-sm font-bold text-ivory">
                              {g.courtRoom ?? '—'}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium"><bdi>{g.bench ?? t('cl.noBench')}</bdi></span>
                              <span className="text-xs text-ink-soft">
                                {g.courtRoom ? `${t('cl.room', { n: g.courtRoom })} · ` : ''}
                                {t('cause.full.cases', { n: g.entries.length })}
                              </span>
                            </span>
                            {ownHere > 0 && <Badge tone="bronze">{t('cause.full.yours', { n: ownHere })}</Badge>}
                            <ChevronDown className="h-4 w-4 shrink-0 text-ink-soft transition group-open:rotate-180" aria-hidden />
                          </summary>
                          <ol className="divide-y divide-line border-t border-line">
                            {g.entries.map((e, i) => {
                              const own = isMine(e);
                              return (
                                <li key={`${e.caseNo}-${i}`} className={`grid grid-cols-[3rem_1fr] gap-x-3 px-4 py-2.5 text-sm ${own ? 'bg-bronze/10' : ''}`}>
                                  <span className="font-serif text-base font-bold tabular-nums text-ink-soft">{e.srNo ?? '—'}</span>
                                  <span className="min-w-0">
                                    <bdi className="font-medium">{e.caseNo}</bdi>
                                    {own && (
                                      <span className="ms-2 align-middle">
                                        <Badge tone="bronze">{t('cause.full.yourCase')}</Badge>
                                      </span>
                                    )}
                                    {e.title && <span className="block text-ink"><bdi>{e.title}</bdi></span>}
                                    {e.stage && <span className="block text-xs text-ink-soft"><bdi>{e.stage}</bdi></span>}
                                    {e.fetchedAt && <span className="block text-xs text-danger">{when(e.fetchedAt)}</span>}
                                  </span>
                                </li>
                              );
                            })}
                          </ol>
                        </details>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
