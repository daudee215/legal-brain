'use client';

import { AlertTriangle, ArrowRight, CalendarCheck, CheckCircle2, CloudDownload, CloudOff, HelpCircle, RefreshCw, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { complete, partNames, type Dropped, type Finding } from '../../lib/autoCauseList';
import { formatDate, formatClock, formatDayDate } from '../../lib/dates';
import { useLang, type LangCtx } from '../../lib/i18n';
import { Badge, btn, Card, CardTitle } from '../ui';
import { ConfirmDialog, type Confirm } from '../ui/ConfirmDialog';
import { useToast } from '../ui/Toast';
import type { AutoCauseLists } from './useAutoCauseLists';

const when = (iso: string) => `${formatClock(iso)} · ${formatDate(iso)}`;

/** Where in the list a case sits, e.g. "Court 3 · Sr. 12". */
function placeOf(at: { courtRoom?: string; srNo?: number }, t: LangCtx['t']): string {
  return [at.courtRoom ? t('cause.auto.room', { n: at.courtRoom }) : '', at.srNo ? t('cause.auto.sr', { n: at.srNo }) : ''].filter(Boolean).join(' · ');
}

/** The judge and, for a court with several seats, the city ("Mr. Justice … (Multan)", "Sukkur Registry"). */
const Bench = ({ name }: { name?: string }) => (name ? <p className="text-xs text-ink-soft"><bdi>{name}</bdi></p> : null);

function CaseHead({ caseId, courtId, auto }: { caseId: string; courtId: string; auto: AutoCauseLists }) {
  const c = auto.cases.find((x) => x.id === caseId);
  const court = auto.courts.find((x) => x.id === courtId);
  return (
    <>
      <Link href={`/app/case/?id=${caseId}`} className="font-medium hover:text-bronze">
        <bdi>{c?.title}</bdi>
      </Link>
      <p className="text-xs text-ink-soft">
        <bdi>{c?.caseNo}</bdi> · <bdi>{court?.shortName ?? courtId}</bdi>
      </p>
    </>
  );
}

function FindingRow({ f, auto, kind, onDone, ask }: { f: Finding; auto: AutoCauseLists; kind: 'other' | 'possible'; onDone: (msg: string) => void; ask: (c: Confirm) => void }) {
  const { t } = useLang();
  const c = auto.cases.find((x) => x.id === f.caseId);
  if (!c) return null;
  const place = placeOf(f.hit, t);
  const accept = () => {
    auto.accept(f);
    onDone(t(kind === 'other' ? 'cause.auto.dateSet' : 'cause.auto.confirmed', { date: formatDate(f.date) }));
  };
  // Moving a hearing to an earlier day loses the later date from the diary, and "this is my case" says nothing about
  // the date changing, so both are asked first.
  const press = () => {
    if (!f.diaryDay || f.date === f.diaryDay || (kind === 'other' && f.date > f.diaryDay)) return accept();
    ask({
      title: t(f.date < f.diaryDay ? 'cause.auto.earlierTitle' : 'cause.auto.changeTitle'),
      body: <p>{t('cause.auto.earlierBody', { diary: formatDayDate(f.diaryDay), date: formatDayDate(f.date) })}</p>,
      confirm: t(kind === 'other' ? 'cause.auto.update' : 'cause.auto.yes'),
      run: accept,
    });
  };
  return (
    <li className="rounded-2xl border border-line bg-paper p-4">
      <div className="min-w-0">
        <CaseHead caseId={f.caseId} courtId={f.court} auto={auto} />
        <p className="mt-2 text-sm">
          {kind === 'other' ? (
            <span className="font-semibold text-ink">{t(f.also ? 'cause.auto.alsoListed' : 'cause.auto.listedOn', { date: formatDayDate(f.date) })}</span>
          ) : (
            t(f.hit.application ? 'cause.auto.byApplication' : f.hit.sameNo ? 'cause.auto.byNumber' : 'cause.auto.byName', { date: formatDayDate(f.date) })
          )}
          {place ? ` (${place})` : ''}
        </p>
        <Bench name={f.hit.bench} />
        {f.also && f.diaryDay ? (
          <p className="text-sm">{t('cause.auto.diaryToo', { date: formatDayDate(f.diaryDay) })}</p>
        ) : f.diaryDay !== f.date ? (
          <p className="text-sm text-danger">{f.diaryDay ? t('cause.auto.diarySays', { date: formatDayDate(f.diaryDay) }) : t('cause.auto.noDiary')}</p>
        ) : null}
        <p dir="ltr" className="mt-2 truncate rounded-lg bg-cream/70 px-2 py-1 font-mono text-[11px] text-ink-soft" title={f.hit.line}>
          {f.hit.line}
        </p>
      </div>
      {auto.canEdit ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={f.also ? btn.ghost : btn.bronze} onClick={press}>
            <CalendarCheck className="h-4 w-4" /> {t(kind === 'other' ? 'cause.auto.update' : 'cause.auto.yes')}
          </button>
          {f.also ? (
            <button type="button" className={btn.ghost} onClick={() => auto.dismiss(f)}>
              <X className="h-4 w-4" /> {t('cause.auto.seen')}
            </button>
          ) : (
            <button type="button" className={btn.ghost} onClick={() => auto.dismiss(f)} aria-label={t('cause.auto.notMineAria', { title: c.title })}>
              <X className="h-4 w-4" /> {t('cause.auto.notMine')}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <Badge>{t('cause.auto.askSenior')}</Badge>
        </div>
      )}
    </li>
  );
}

function DroppedRow({ d, auto }: { d: Dropped; auto: AutoCauseLists }) {
  const { t } = useLang();
  const place = placeOf(d.entry, t);
  return (
    <li className="rounded-2xl border border-line bg-paper p-4">
      <CaseHead caseId={d.caseId} courtId={d.court} auto={auto} />
      <p className="mt-2 text-sm text-danger">
        {t('cause.auto.dropped', { court: auto.courts.find((x) => x.id === d.court)?.shortName ?? d.court, date: formatDayDate(d.date), when: when(d.fetchedAt) })}
      </p>
      {place && <p className="text-xs text-ink-soft">{t('cause.auto.droppedPlace', { place })}</p>}
      <Bench name={d.entry.bench} />
      <button type="button" className={`${btn.ghost} mt-3`} onClick={() => auto.dismissDropped(d)}>
        <X className="h-4 w-4" /> {t('cause.auto.seen')}
      </button>
    </li>
  );
}

/** Status of the automatic lists for `day`, plus everything that needs a lawyer's eye. */
export function AutoCauseListPanel({ day, auto }: { day: string; auto: AutoCauseLists }) {
  const { analysis, download, relevant, courts } = auto;
  const { t } = useLang();
  const toast = useToast();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const indexRows = download?.index?.files ?? [];
  const checks = download?.index?.checks ?? [];
  const failed = download?.failed ?? [];
  const sameToday = analysis?.sameDay.filter((f) => f.date === day) ?? [];
  const nameOf = (id: string) => courts.find((c) => c.id === id)?.shortName ?? id;

  return (
    <Card className="mb-6">
      <CardTitle
        action={
          <button type="button" className="inline-flex items-center gap-1 text-xs text-ink-soft hover:text-bronze" onClick={auto.refresh}>
            <RefreshCw className="h-3.5 w-3.5" /> {t('cause.auto.again')}
          </button>
        }
      >
        {t('cause.auto.title')}
      </CardTitle>
      {!analysis || !download ? (
        <p className="text-sm text-ink-soft">{t('cause.auto.checking')}</p>
      ) : (
        <div className="space-y-5">
          {!complete(download) && relevant.length > 0 && (
            <div role="alert" className="space-y-1.5 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
              {download.indexFailed && (
                <p className="flex items-start gap-2">
                  <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>{download.index ? t('cause.auto.stale', { when: when(download.checkedAt) }) : t('cause.auto.offline')}</span>
                </p>
              )}
              {failed.map((r) => {
                const old = download.files.find((f) => f.court === r.court && f.date === r.date);
                const vars = { court: nameOf(r.court), date: formatDayDate(r.date) };
                return (
                  <p key={r.path} className="flex items-start gap-2">
                    <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>{old ? t('cause.auto.oldCopy', { ...vars, when: when(old.fetchedAt) }) : t('cause.auto.failed', vars)}</span>
                  </p>
                );
              })}
              <button type="button" className={btn.ghost} onClick={auto.refresh}>
                <RefreshCw className="h-4 w-4" /> {t('cause.auto.tryAgain')}
              </button>
            </div>
          )}
          <ul className="space-y-1.5 text-sm" aria-label={t('cause.auto.status')}>
            {relevant.length === 0 && <li className="text-ink-soft">{t('cause.auto.noCases')}</li>}
            {relevant.map((id) => {
              const row = indexRows.find((r) => r.court === id && r.date === day);
              // A list that failed is named above; when the index failed, nobody knows what is published by now.
              if (row ? failed.includes(row) : download.indexFailed) return null;
              const known = indexRows.some((r) => r.court === id) || checks.some((c) => c.court === id);
              const check = checks.find((c) => c.court === id && c.date === day);
              const kept = !!row?.missing?.length && !!download.files.find((f) => f.court === id && f.date === day)?.entries?.some((e) => e.fetchedAt);
              return (
                <li key={id} className="flex items-start gap-2">
                  <CloudDownload className={`mt-0.5 h-4 w-4 shrink-0 ${row ? 'text-ok' : known ? 'text-ink-soft' : 'text-ink-soft/50'}`} aria-hidden />
                  {row ? (
                    <span>
                      {t('cause.auto.fetched', { court: nameOf(id), when: when(row.fetchedAt) })} <span className="text-xs text-ink-soft">· {t('cause.auto.listed', { n: row.count })}</span>
                      {!!row.missing?.length && (
                        <span className="block text-danger">
                          {t('cause.auto.partial', { parts: partNames(row.missing) })} {kept && t('cause.auto.partialKept')}
                        </span>
                      )}
                    </span>
                  ) : check?.result === 'none' ? (
                    <span>{t('cause.auto.notWhenAsked', { court: nameOf(id), date: formatDate(day), when: when(check.at) })}</span>
                  ) : check ? ( // 'failed', or 'ok' while the list itself is not here
                    <span className="text-danger">{t('cause.auto.courtFailed', { court: nameOf(id), date: formatDate(day), when: when(check.at) })}</span>
                  ) : known ? (
                    <span>
                      {t('cause.auto.notYet', { court: nameOf(id), date: formatDate(day) })}{' '}
                      <span className="text-xs text-ink-soft">· {t('cause.auto.checkedAt', { time: formatClock(download.checkedAt) })}</span>
                    </span>
                  ) : (
                    <span>{t('cause.auto.none', { court: nameOf(id) })}</span>
                  )}
                </li>
              );
            })}
          </ul>

          {sameToday.length > 0 && (
            <p className="flex items-start gap-2 text-sm text-ok">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {t('cause.auto.found', { n: sameToday.length, date: formatDate(day) })} {t(auto.canEdit ? 'cause.auto.placeAdded' : 'cause.auto.placeLater')}
              </span>
            </p>
          )}

          {analysis.otherDay.length > 0 && (
            <section>
              <h3 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-danger">
                <AlertTriangle className="h-4 w-4" /> {t('cause.auto.otherTitle')}
              </h3>
              <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {analysis.otherDay.map((f) => (
                  <FindingRow key={`${f.caseId}|${f.date}`} f={f} auto={auto} kind="other" onDone={toast.show} ask={setConfirm} />
                ))}
              </ul>
            </section>
          )}

          {analysis.dropped.length > 0 && (
            <section>
              <h3 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-danger">
                <AlertTriangle className="h-4 w-4" /> {t('cause.auto.droppedTitle')}
              </h3>
              <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {analysis.dropped.map((d) => (
                  <DroppedRow key={`${d.caseId}|${d.date}`} d={d} auto={auto} />
                ))}
              </ul>
            </section>
          )}

          {analysis.possible.length > 0 && (
            <section>
              <h3 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-bronze">
                <HelpCircle className="h-4 w-4" /> {t('cause.auto.possibleTitle')}
              </h3>
              <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {analysis.possible.map((f) => (
                  <FindingRow key={`${f.caseId}|${f.date}`} f={f} auto={auto} kind="possible" onDone={toast.show} ask={setConfirm} />
                ))}
              </ul>
            </section>
          )}
          <p className="text-xs text-ink-soft">{t('cause.auto.footer')}</p>
        </div>
      )}
      <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} />
      {toast.node}
    </Card>
  );
}

function AlertLine({ icon: Icon, text }: { icon: typeof AlertTriangle; text: string }) {
  const { t } = useLang();
  return (
    <Link
      href="/app/cause-list/"
      className="flex items-center gap-3 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm transition hover:border-danger/50"
    >
      <Icon className="h-4 w-4 shrink-0 text-danger" aria-hidden />
      <span className="flex-1">
        {text}{' '}
        <span className="inline-flex items-center gap-1 font-medium text-bronze">
          {t('cause.auto.review')} <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
        </span>
      </span>
    </Link>
  );
}

/** On the Today page: one line when the automatic lists found something to look at, and one when they could not be read. */
export function AutoCauseListAlert({ auto }: { auto: AutoCauseLists }) {
  const { t } = useLang();
  const other = auto.analysis?.otherDay.length ?? 0;
  const dropped = auto.analysis?.dropped.length ?? 0;
  const possible = auto.analysis?.possible.length ?? 0;
  const line = (key: string, n: number) => t(`cause.auto.${key}${n === 1 ? '1' : 'N'}`, { n });
  const lines = [other && line('alertOther', other), dropped && line('alertDropped', dropped), !other && !dropped && possible && line('alertPossible', possible)].filter(Boolean);
  const unread = auto.relevant.length > 0 && !!auto.download && !complete(auto.download);
  return (
    <>
      {lines.length > 0 && <AlertLine icon={AlertTriangle} text={lines.join(' ')} />}
      {unread && <AlertLine icon={CloudOff} text={t('cause.auto.alertFailed')} />}
    </>
  );
}
