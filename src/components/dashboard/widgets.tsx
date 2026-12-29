'use client';

import { motion } from 'framer-motion';
import {
  Eye,
  EyeOff,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  ExternalLink,
  FileText,
  Hourglass,
  NotebookPen,
  Gavel,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { overdueCases } from '../../lib/clashes';
import { formatDate, formatClock, greeting, pktDateKey, todayKey, weekdayIn } from '../../lib/dates';
import { pkr } from '../../lib/money';
import type { FeeRow, HearingRow } from '../../lib/repo';
import type { ActivityItem, Case, CaseCategory, CaseStats, Court } from '../../types';
import { useLang } from '../../lib/i18n';
import { CountUp } from '../motion';
import { IMG } from '../marketing/images';
import { Card, CardTitle, EmptyState, StatusBadge, btn } from '../ui';
import { LockBadge } from '../ui/Privacy';
import { BarList, Ring, Sparkline } from './charts';

export { pkr };
export const pkrShort = (n: number) => (n >= 100000 ? `Rs ${(n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.?0+$/, '')} lakh` : pkr(n));

/**
 * The hearing to show as "Next up", from cases in date order: the next one today by the clock, then one of today's still
 * without an outcome (courts call cases all day, so a passed time does not mean it is over), then the next day's.
 */
export function pickNextUp(cases: Case[], now: number = Date.now()): Case | undefined {
  const today = todayKey(new Date(now));
  const isToday = (c: Case) => pktDateKey(c.nextHearing!) === today;
  const ahead = cases.find((c) => Date.parse(c.nextHearing!) >= now);
  if (ahead && isToday(ahead)) return ahead;
  return cases.find((c) => isToday(c) && !c.hearings.some((h) => pktDateKey(h.date) === today)) ?? ahead;
}

/** Live "in 2h 15m" label for a hearing today; "Tomorrow" or the number of calendar days for a later one. */
function Countdown({ iso }: { iso: string }) {
  const { t: tr } = useLang();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  if (now === null) return null;
  const ms = new Date(iso).getTime() - now;
  let label: string;
  if (Number.isNaN(ms)) return null;
  if (ms < 0) return null;
  else {
    const mins = Math.round(ms / 60000);
    const days = Math.round((Date.parse(pktDateKey(iso)) - Date.parse(todayKey(new Date(now)))) / 86_400_000);
    label = days >= 1 ? (days === 1 ? tr('dash.tomorrow') : tr('dash.inDays', { n: days })) : mins >= 60 ? tr('dash.inHM', { h: Math.floor(mins / 60), m: mins % 60 }) : tr('dash.inMin', { n: mins });
  }
  return <p className="mt-3 inline-flex rounded-full bg-bronze/25 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-bronze-soft">{label}</p>;
}

export function WelcomeHero({
  name,
  todayCount,
  weekCount,
  next,
}: {
  name: string;
  todayCount: number;
  weekCount: number;
  next?: { case: Case; court?: Court };
}) {
  const { t: tr, dir, lang } = useLang();
  const first = name.split(' ')[0];
  const t = todayKey();
  const todayText = todayCount === 0 ? tr('dash.todayNone') : todayCount === 1 ? tr('dash.todayOne') : tr('dash.todayMany', { n: todayCount });
  const g = greeting();
  const greetKey = g === 'Good morning' ? 'dash.goodMorning' : g === 'Good afternoon' ? 'dash.goodAfternoon' : 'dash.goodEvening';
  return (
    <section className="relative isolate overflow-hidden rounded-3xl bg-night p-6 text-ivory shadow-xl shadow-night/20 sm:p-8">
      <div
        className="absolute inset-0 -z-10 bg-cover bg-center opacity-20 mix-blend-luminosity"
        style={{ backgroundImage: `url(${IMG.library})` }}
        aria-hidden
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-night via-night/95 to-night/60" aria-hidden />
      <div className="pointer-events-none absolute -end-24 -top-24 -z-10 h-72 w-72 rounded-full bg-bronze/30 blur-3xl" aria-hidden />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-bronze-soft">
            {weekdayIn(t, lang)} · {formatDate(t)}
          </p>
          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="mt-3 text-3xl font-bold leading-tight text-ivory sm:text-4xl"
          >
            {tr(greetKey)}{dir === 'rtl' ? '،' : ','}
            <br />
            <span className="bronze-text">{tr('dash.advocate', { name: first })}</span>
          </motion.h1>
          <p className="mt-3 max-w-xl text-ivory/75">
            {todayText} {tr('dash.week', { n: weekCount })}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/app/cause-list/"
              className="group inline-flex items-center gap-2 rounded-lg bg-ivory px-4 py-2.5 text-sm font-medium text-night shadow-lg transition hover:-translate-y-0.5"
            >
              {tr('dash.openCause')} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1" />
            </Link>
            <Link
              href="/app/case-law/"
              className="inline-flex items-center gap-2 rounded-lg border border-white/25 px-4 py-2.5 text-sm font-medium text-ivory backdrop-blur transition hover:bg-white/10"
            >
              <Gavel className="h-4 w-4 text-bronze-soft" aria-hidden /> {tr('dash.caseLaw')}
            </Link>
          </div>
        </div>
        {next && (
          <motion.div
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.7, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="w-full rounded-2xl border border-white/15 bg-white/[0.06] p-4 backdrop-blur-md lg:w-72"
          >
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-bronze-soft">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bronze-soft/70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-bronze-soft" />
              </span>
              {tr('dash.nextUp')}
            </p>
            <Link href={`/app/case/?id=${next.case.id}`} className="mt-2 block font-serif text-lg font-semibold leading-snug text-ivory hover:underline">
              {next.case.title}
            </Link>
            <p className="mt-1 text-xs text-ivory/65">
              {formatDate(next.case.nextHearing!)} · {formatClock(next.case.nextHearing!)} · {next.court?.shortName}
            </p>
            <p className="mt-2 text-xs text-ivory/80">{next.case.stage}</p>
            <Countdown iso={next.case.nextHearing!} />
          </motion.div>
        )}
      </div>
    </section>
  );
}

export function KpiTile({
  label,
  value,
  prefix,
  hint,
  icon: Icon,
  spark,
  id,
  href,
}: {
  label: string;
  value: number;
  prefix?: string;
  hint?: string;
  icon: LucideIcon;
  spark?: number[];
  id: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-ink-soft">{label}</span>
        <span className="chip-bronze grid h-8 w-8 place-items-center rounded-lg text-bronze transition group-hover:bg-bronze group-hover:text-ivory dark:group-hover:text-paper">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      </div>
      <p className={`mt-2 whitespace-nowrap font-serif font-bold ${prefix ? "text-2xl xl:text-[1.7rem]" : "text-3xl"}`}>
        <CountUp to={value} prefix={prefix} />
      </p>
      {hint && <p className="mt-0.5 text-xs text-ink-soft">{hint}</p>}
      {spark && <div className="mt-2">{<Sparkline data={spark} id={id} />}</div>}
    </>
  );
  const cls =
    'card-fx lift group relative block overflow-hidden rounded-2xl border border-line bg-paper p-4';
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function TodayHearings({ rows }: { rows: HearingRow[] }) {
  const { t: tr } = useLang();
  return (
    <Card>
      <CardTitle action={<Link href="/app/cause-list/" className="text-sm text-bronze hover:underline">{tr('dash.fullCause')}</Link>}>
        {tr('dash.todaysHearings')}
      </CardTitle>
      {rows.length === 0 ? (
        <EmptyState title={tr('dash.noHearings')} body={tr('dash.quiet')} />
      ) : (
        <ol className="relative space-y-1 before:absolute before:bottom-3 before:start-[4.6rem] before:top-3 before:w-px before:bg-line">
          {rows.map(({ case: c, court, entry }, i) => (
            <motion.li
              key={c.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.08 * i, duration: 0.4 }}
              className="group relative grid grid-cols-[4rem_1fr] gap-5 rounded-xl py-2.5 pe-2 transition hover:bg-cream/70"
            >
              <div className="pt-0.5 text-end">
                <p className="text-sm font-semibold tabular-nums">{c.nextHearing ? formatClock(c.nextHearing) : '—'}</p>
                <p className="text-[11px] text-ink-soft">{court.shortName}</p>
              </div>
              <span className="absolute start-[4.6rem] top-4 h-2.5 w-2.5 -translate-x-1/2 rtl:translate-x-1/2 rounded-full border-2 border-paper bg-bronze ring-2 ring-bronze/30" aria-hidden />
              <div className="min-w-0 ps-2">
                <Link href={`/app/case/?id=${c.id}`} className="font-medium leading-snug hover:text-bronze">
                  {c.title}
                </Link>{' '}
                <LockBadge item={c} />
                <p className="text-xs text-ink-soft">
                  {c.caseNo} · {c.stage}
                  {entry ? ` · Ct ${entry.courtRoom}, Sr. ${entry.srNo}` : ''}
                </p>
                {court.statusUrl && (
                  <a
                    href={court.statusUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs text-bronze opacity-80 hover:underline group-hover:opacity-100"
                  >
                    {tr('dash.checkCourt')} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </motion.li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function UpcomingList({ cases, courts }: { cases: Case[]; courts: Court[] }) {
  const { t: tr } = useLang();
  return (
    <Card>
      <CardTitle>{tr('dash.next7')}</CardTitle>
      {cases.length === 0 ? (
        <EmptyState title={tr('dash.nothingScheduled')} body={tr('dash.noHearingsWeek')} />
      ) : (
        <ul className="space-y-2">
          {cases.map((c) => {
            const [day, mon] = formatDate(c.nextHearing!).split(' ');
            return (
              <li key={c.id}>
                <Link href={`/app/case/?id=${c.id}`} className="group flex items-start gap-3 rounded-xl p-1.5 transition hover:bg-cream/70">
                  <div className="w-12 shrink-0 rounded-lg border border-line bg-cream py-1 text-center transition group-hover:border-bronze/40">
                    <p className="text-[10px] uppercase text-ink-soft">{mon}</p>
                    <p className="font-serif text-lg font-bold leading-none">{day}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium group-hover:text-bronze">{c.title}</p>
                    <p className="text-xs text-ink-soft">
                      {courts.find((x) => x.id === c.courtId)?.shortName} · {c.stage}
                    </p>
                    <span className="mt-1 flex empty:hidden">
                      <LockBadge item={c} />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

export function CaseBreakdown({ stats, courts }: { stats: CaseStats; courts: Court[] }) {
  const { t: tr } = useLang();
  if (stats.total === 0) {
    return (
      <Card>
        <CardTitle>{tr('dash.yourCases')}</CardTitle>
        <EmptyState
          title={tr('dash.noCases')}
          body={tr('dash.noCasesBody')}
          action={<Link href="/app/cases/" className={btn.primary}>{tr('dash.addCase')}</Link>}
        />
      </Card>
    );
  }
  const cat = (Object.entries(stats.byCategory) as [CaseCategory, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label: tr(`cat.${label}`, undefined, label), value }));
  const court = Object.entries(stats.byCourt)
    .sort((a, b) => b[1] - a[1])
    .map(([id, value]) => ({ label: courts.find((c) => c.id === id)?.shortName ?? id, value }));
  return (
    <Card>
      <CardTitle action={<Link href="/app/cases/" className="text-sm text-bronze hover:underline">{tr('dash.allCases')}</Link>}>{tr('dash.yourCases')}</CardTitle>
      <div className="mb-5 flex flex-wrap gap-x-4 gap-y-2">
        {(Object.keys(stats.byStatus) as (keyof CaseStats['byStatus'])[]).map((s) =>
          stats.byStatus[s] ? (
            <span key={s} className="inline-flex items-center gap-1.5">
              <StatusBadge status={s} />
              <span className="text-sm font-medium tabular-nums">{stats.byStatus[s]}</span>
            </span>
          ) : null,
        )}
      </div>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div>
          <h3 className="mb-3 font-sans text-xs font-semibold uppercase tracking-wide text-ink-soft">{tr('dash.byCategory')}</h3>
          <BarList rows={cat} />
        </div>
        <div>
          <h3 className="mb-3 font-sans text-xs font-semibold uppercase tracking-wide text-ink-soft">{tr('dash.byCourt')}</h3>
          <BarList rows={court} />
        </div>
      </div>
    </Card>
  );
}

/** The Fees card can be hidden, so client names and amounts are not on screen in front of visitors. */
function HideFees({ onHide }: { onHide?: () => void }) {
  const { t: tr } = useLang();
  if (!onHide) return null;
  return (
    <button type="button" onClick={onHide} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-ink-soft hover:bg-line/50 hover:text-ink" aria-label={tr('dash.hideFees')}>
      <EyeOff className="h-4 w-4" aria-hidden /> {tr('dash.hide')}
    </button>
  );
}

export function FeesHiddenCard({ onShow }: { onShow: () => void }) {
  const { t: tr } = useLang();
  return (
    <Card>
      <CardTitle
        action={
          <button type="button" onClick={onShow} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm text-bronze hover:bg-line/50" aria-label={tr('dash.showFees')}>
            <Eye className="h-4 w-4" aria-hidden /> {tr('dash.show')}
          </button>
        }
      >
        {tr('dash.fees')}
      </CardTitle>
      <p className="text-sm text-ink-soft">{tr('dash.feesHidden')}</p>
    </Card>
  );
}

export function FeesCard({ agreed, received, outstanding, rows, onHide }: { agreed: number; received: number; outstanding: number; rows: (FeeRow & { case: Case })[]; onHide?: () => void }) {
  const { t: tr } = useLang();
  if (agreed === 0) {
    return (
      <Card>
        <CardTitle action={<HideFees onHide={onHide} />}>{tr('dash.fees')}</CardTitle>
        <EmptyState title={tr('dash.noFees')} body={tr('dash.noFeesBody')} />
      </Card>
    );
  }
  const due = rows.filter((r) => r.outstanding > 0).slice(0, 4);
  return (
    <Card>
      <CardTitle
        action={
          <span className="flex items-center gap-1">
            <Link href="/app/cases/" className="px-1 text-sm text-bronze hover:underline">{tr('dash.byCase')}</Link>
            <HideFees onHide={onHide} />
          </span>
        }
      >{tr('dash.fees')}</CardTitle>
      <div className="flex items-center gap-5">
        <Ring value={(agreed - outstanding) / agreed} label={tr('dash.collected')} />
        <dl className="min-w-0 space-y-2 text-sm">
          <div>
            <dt className="text-xs text-ink-soft">{tr('dash.received')}</dt>
            <dd className="font-serif text-xl font-bold">{pkrShort(received)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-soft">{tr('dash.outstanding')}</dt>
            <dd className="font-serif text-xl font-bold text-danger">{pkrShort(outstanding)}</dd>
          </div>
        </dl>
      </div>
      {due.length > 0 && (
        <>
          <h3 className="mb-2 mt-5 font-sans text-xs font-semibold uppercase tracking-wide text-ink-soft">{tr('dash.largest')}</h3>
          <ul className="divide-y divide-line">
            {due.map((r) => (
              <li key={r.caseId}>
                <Link href={`/app/case/?id=${r.caseId}&tab=fees`} className="flex items-center justify-between gap-3 py-2 text-sm hover:text-bronze">
                  <span className="min-w-0 truncate">{r.case.title}</span>
                  <span className="shrink-0 font-medium tabular-nums">{pkr(r.outstanding)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

const ACT_ICON: Record<ActivityItem['kind'], LucideIcon> = { hearing: CalendarClock, diary: NotebookPen, document: FileText, payment: Wallet };

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  const { t: tr } = useLang();
  return (
    <Card>
      <CardTitle>{tr('dash.activity')}</CardTitle>
      {items.length === 0 ? (
        <EmptyState title={tr('dash.nothingYet')} body={tr('dash.activityBody')} />
      ) : (
        <ul className="space-y-4">
          {items.map((a, i) => {
            const Icon = ACT_ICON[a.kind];
            const inner = (
              <>
                <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-bronze/10 text-bronze">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{a.title}</span>
                  <span className="line-clamp-1 text-xs text-ink-soft">{a.detail}</span>
                </span>
                <span className="shrink-0 text-[11px] text-ink-soft">{formatDate(a.date).split(' ').slice(0, 2).join(' ')}</span>
              </>
            );
            return (
              <motion.li key={`${a.kind}-${a.date}-${i}`} initial={{ opacity: 0, y: 6 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.04 * i }}>
                {a.href ? (
                  <Link href={a.href} className="flex items-center gap-3 hover:text-bronze">
                    {inner}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3">{inner}</div>
                )}
              </motion.li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** Matters that need a decision: dates that passed with no outcome, judgments reserved, and live cases with no next date. */
export function AttentionCard({ cases }: { cases: Case[] }) {
  const { t: tr } = useLang();
  const overdue = overdueCases(cases, todayKey());
  const reserved = cases.filter((c) => c.status === 'reserved' && !overdue.includes(c));
  const noDate = cases.filter((c) => !c.nextHearing && (c.status === 'pending' || c.status === 'adjourned'));
  const items = [
    ...overdue.map((c) => ({ c, icon: AlertTriangle, why: pktDateKey(c.nextHearing!) ? tr('dash.overdueWhy', { date: formatDate(c.nextHearing!) }) : tr('today.badDate') })),
    ...reserved.map((c) => ({ c, icon: Hourglass, why: tr('dash.reservedWhy') })),
    ...noDate.map((c) => ({ c, icon: AlertTriangle, why: tr('dash.noDateWhy') })),
  ];
  return (
    <Card>
      <CardTitle>{tr('dash.attention')}</CardTitle>
      {items.length === 0 ? (
        <EmptyState title={tr('dash.allClear')} body={tr('dash.allClearBody')} />
      ) : (
        <ul className="space-y-2">
          {items.map(({ c, icon: Icon, why }) => (
            <li key={c.id}>
              <Link href={`/app/case/?id=${c.id}`} className="group flex items-start gap-3 rounded-xl border border-line p-3 transition hover:border-bronze/40 hover:bg-cream/60">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-bronze" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.title}</span>
                  <span className="text-xs text-ink-soft">{why}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-soft transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-bronze" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
