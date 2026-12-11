'use client';

import { Briefcase, CalendarX2, Clock, Gavel } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { BarList } from '../../../components/dashboard/charts';
import { useRole } from '../../../components/shell/RoleProvider';
import { Card, CardTitle, EmptyState, PageHeader, StatTile } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { addDays, formatPkIn, todayKey } from '../../../lib/dates';
import { useLang } from '../../../lib/i18n';
import { courtInsights, feesByClient, hearingsByMonth, isOpen, needsNextDate, oldestOpen } from '../../../lib/insights';
import { can } from '../../../lib/permissions';
import { getDb } from '../../../lib/store';
import { useData } from '../../../lib/useData';
import { minutesByPerson } from '../../../lib/workLog';

const rs = (n: number) => n.toLocaleString('en-PK');
const SHOW = 8;

/** Practice insights: courts, waiting times, cases needing a date, the oldest matters and fees by client. */
export default function InsightsPage() {
  const { t, lang } = useLang();
  const { role } = useRole();
  const seeFees = can(role, 'billing');
  const [allDates, setAllDates] = useState(false);

  const data = useData(async () => {
    const db = getDb();
    const today = todayKey();
    const since = addDays(today, -90);
    const courts = courtInsights(db.cases, db.courts);
    const totals = courts.reduce((s, r) => ({ h: s.h + r.hearings, a: s.a + r.adjourned }), { h: 0, a: 0 });
    const gaps = courts.filter((r) => r.avgGapDays !== null);
    return {
      today,
      open: db.cases.filter(isOpen).length,
      recent: db.cases.reduce((n, c) => n + (c.hearings ?? []).filter((h) => h.date >= since && h.date <= today).length, 0),
      adjournedPct: totals.h ? Math.round((100 * totals.a) / totals.h) : 0,
      avgGap: gaps.length ? Math.round(gaps.reduce((s, r) => s + (r.avgGapDays ?? 0) * r.hearings, 0) / gaps.reduce((s, r) => s + r.hearings, 0)) : null,
      courts,
      needDate: needsNextDate(db.cases, today),
      oldest: oldestOpen(db.cases, today, SHOW),
      fees: feesByClient(db.fees ?? [], db.cases, db.clients),
      months: hearingsByMonth(db.cases, today, 12),
      hours: minutesByPerson(db.cases, db.chamber.members, addDays(today, -29), today),
    };
  });

  if (!data) return <Loading label={t('ins.loading')} />;
  const dates = allDates ? data.needDate : data.needDate.slice(0, SHOW);
  const monthLabel = (m: string) => formatPkIn(`${m}-01T12:00:00+05:00`, lang).replace(/^\d+\s*/, '');

  return (
    <>
      <PageHeader title={t('ins.title')} subtitle={t('ins.subtitle')} />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={t('ins.open')} value={data.open} icon={Briefcase} />
        <StatTile label={t('ins.hearings90')} value={data.recent} icon={Gavel} />
        <StatTile label={t('ins.adjournedPct')} value={`${data.adjournedPct}%`} icon={CalendarX2} />
        <StatTile label={t('ins.avgGap')} value={data.avgGap === null ? '—' : t('ins.days', { n: data.avgGap })} icon={Clock} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardTitle>{t('ins.byCourt')}</CardTitle>
          <p className="mb-4 text-xs text-ink-soft">{t('ins.byCourtHelp')}</p>
          {data.courts.length === 0 ? (
            <EmptyState title={t('ins.noHearings')} body={t('ins.noHearingsBody')} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-start text-xs uppercase tracking-wide text-ink-soft">
                    <th className="py-2 pe-3 text-start font-medium">{t('ins.court')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('ins.colHearings')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('ins.colAdjourned')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('ins.colWait')}</th>
                    <th className="ps-3 py-2 text-end font-medium">{t('ins.colOpen')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.courts.map((r) => (
                    <tr key={r.courtId} className="border-b border-line/60 last:border-0">
                      <td className="py-2 pe-3">
                        <span className="font-medium">{r.name}</span>
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">{r.hearings}</td>
                      <td className={`px-3 py-2 text-end tabular-nums ${r.adjournedPct >= 60 ? 'font-semibold text-danger' : ''}`}>
                        {r.hearings ? `${r.adjournedPct}%` : '—'}
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">{r.avgGapDays === null ? '—' : t('ins.days', { n: r.avgGapDays })}</td>
                      <td className="ps-3 py-2 text-end tabular-nums">{r.openCases}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardTitle>
            {t('ins.needDate')} <span className="text-ink-soft">({data.needDate.length})</span>
          </CardTitle>
          <p className="mb-3 text-xs text-ink-soft">{t('ins.needDateHelp')}</p>
          {data.needDate.length === 0 ? (
            <p className="text-sm text-ok">{t('ins.allDated')}</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {dates.map((c) => (
                <li key={c.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <Link href={`/app/case/?id=${c.id}`} className="min-w-0 truncate font-medium hover:text-bronze">
                    {c.title}
                  </Link>
                  <span className="shrink-0 text-xs text-ink-soft">{c.nextHearing ? t('ins.passed', { date: formatPkIn(c.nextHearing, lang) }) : t('ins.noDate')}</span>
                </li>
              ))}
            </ul>
          )}
          {!allDates && data.needDate.length > SHOW && (
            <button className="mt-2 text-sm font-medium text-bronze hover:underline" onClick={() => setAllDates(true)}>
              {t('ins.more', { n: data.needDate.length - SHOW })}
            </button>
          )}
        </Card>

        <Card>
          <CardTitle>{t('ins.oldest')}</CardTitle>
          {data.oldest.length === 0 ? (
            <p className="text-sm text-ink-soft">{t('ins.noOpen')}</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {data.oldest.map(({ c, days }) => (
                <li key={c.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <Link href={`/app/case/?id=${c.id}`} className="min-w-0 truncate font-medium hover:text-bronze">
                    {c.title}
                  </Link>
                  <span className="shrink-0 tabular-nums text-xs text-ink-soft">
                    {days >= 365 ? t('ins.pendingFor', { y: Math.floor(days / 365), m: Math.floor((days % 365) / 30) }) : t('ins.pendingDays', { n: days })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardTitle>{t('ins.perMonth')}</CardTitle>
          <BarList rows={data.months.map((m) => ({ label: monthLabel(m.month), value: m.count }))} />
        </Card>

        {data.hours.length > 0 && (
          <Card>
            <CardTitle>{t('ins.hours')}</CardTitle>
            <BarList rows={data.hours.map((r) => ({ label: r.name, value: Math.round(r.minutes / 6) / 10 }))} />
          </Card>
        )}

        {seeFees && data.fees.length > 0 && (
          <Card>
            <CardTitle>{t('ins.fees')}</CardTitle>
            <p className="mb-3 text-xs text-ink-soft">{t('ins.feesHelp')}</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-ink-soft">
                    <th className="py-2 pe-3 text-start font-medium">{t('ins.client')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('ins.agreed')}</th>
                    <th className="px-3 py-2 text-end font-medium">{t('ins.received')}</th>
                    <th className="ps-3 py-2 text-end font-medium">{t('ins.outstanding')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.fees.slice(0, 12).map((r) => (
                    <tr key={r.clientId} className="border-b border-line/60 last:border-0">
                      <td className="py-2 pe-3">
                        <span className="font-medium">{r.name}</span>
                        <span className="ms-2 text-xs text-ink-soft">{r.pct}%</span>
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums">{rs(r.agreed)}</td>
                      <td className="px-3 py-2 text-end tabular-nums">{rs(r.received)}</td>
                      <td className={`ps-3 py-2 text-end tabular-nums ${r.outstanding ? 'font-semibold' : ''}`}>{rs(r.outstanding)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
