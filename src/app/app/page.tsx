'use client';

import { BellRing, CalendarClock, CalendarDays, Scale, Wallet } from 'lucide-react';
import Link from 'next/link';
import { HearingLoadChart } from '../../components/dashboard/charts';
import {
  ActivityFeed,
  AttentionCard,
  CaseBreakdown,
  FeesCard,
  FeesHiddenCard,
  KpiTile,
  pickNextUp,
  TodayHearings,
  UpcomingList,
  WelcomeHero,
} from '../../components/dashboard/widgets';
import { DeadlinesDueCard } from '../../components/dashboard/DeadlinesDue';
import { MonthlyReport } from '../../components/dashboard/MonthlyReport';
import { Stagger, StaggerItem } from '../../components/motion';
import { useRole } from '../../components/shell/RoleProvider';
import { Card, CardTitle } from '../../components/ui';
import { Loading } from '../../components/ui/Loading';
import { ScheduleToggle, useSchedule } from '../../components/ui/Privacy';
import { useToast } from '../../components/ui/Toast';
import { useLang } from '../../lib/i18n';
import { addDays, formatDate, pktHour, todayKey } from '../../lib/dates';
import { nextCourtDay, remindersFor } from '../../lib/reminders';
import { can } from '../../lib/permissions';
import { scheduleDb } from '../../lib/privateSplit';
import { caseStats, feeSummary, hearingLoad, hearingsOn, listCases, listClients, listCourts, recentActivity, upcomingHearings } from '../../lib/repo';
import { getDb } from '../../lib/store';
import { FirstSteps } from '../../components/dashboard/FirstSteps';
import { useData } from '../../lib/useData';
import { useToday } from '../../lib/useToday';
import { setHidden, usePersonal } from '../../lib/personal';

export default function DashboardPage() {
  const { t: tr } = useLang();
  const { member, role } = useRole();
  const toast = useToast();
  const personal = usePersonal();
  const schedule = useSchedule();
  const day = useToday();
  const data = useData(async () => {
    const t = todayKey();
    // Hearings follow the schedule this person picked (Chamber and Firm); the practice totals stay whole.
    const db = schedule.available ? scheduleDb(getDb(), schedule.view, member.id) : getDb();
    const [today, week, stats, courts, load, fees, activity, cases, nextUp] = await Promise.all([
      hearingsOn(t, db),
      upcomingHearings(addDays(t, 1), 7, db),
      caseStats(),
      listCourts(),
      hearingLoad(addDays(t, -30), 61, db),
      feeSummary(),
      recentActivity(t, 20),
      listCases({}),
      upcomingHearings(t, 60, db),
    ]);
    const remindDay = nextCourtDay(t);
    const remindLeft = remindersFor(remindDay, await hearingsOn(remindDay, db), await listClients()).filter((r) => !r.sent).length;
    return { t, today, week, stats, courts, load, fees, activity, cases, nextUp, remindDay, remindLeft };
  }, [schedule.available, schedule.view, member.id, day]);

  if (!data) return <Loading label={tr('dash.loading')} />;
  const { t, today, week, stats, courts, load, fees, activity, cases, nextUp, remindDay, remindLeft } = data;
  const active = stats.byStatus.pending + stats.byStatus.adjourned + stats.byStatus.reserved;
  const nextCase = pickNextUp(nextUp);
  const counts = load.map((d) => d.count);
  const past = counts.slice(16, 31);
  const ahead = counts.slice(30, 45);
  const seeFees = can(role, 'billing');
  const feesHidden = personal.hidden.includes('fees');
  const showFeeTile = seeFees && !feesHidden;

  return (
    <div className="space-y-6">
      <WelcomeHero
        name={member.name}
        todayCount={today.length}
        weekCount={week.length}
        next={nextCase ? { case: nextCase, court: courts.find((c) => c.id === nextCase.courtId) } : undefined}
      />

      {remindLeft > 0 && pktHour() >= 15 && (
        <Link
          href="/app/today/#reminders"
          className="flex items-center gap-3 rounded-2xl border border-bronze/40 bg-bronze/10 px-4 py-3 text-sm transition hover:bg-bronze/15"
        >
          <BellRing className="h-5 w-5 shrink-0 text-bronze" aria-hidden />
          <span className="min-w-0 flex-1">
            {tr('dash.reminded', { n: '%%', date: formatDate(remindDay) }).split('%%').flatMap((part, i) => (i === 0 ? [part] : [<b key="n">{remindLeft === 1 ? tr('dash.clientOne') : tr('dash.clientMany', { n: remindLeft })}</b>, part]))}
          </span>
          <span className="font-medium text-bronze">{tr('dash.sendReminders')} <span className="inline-block rtl:rotate-180">→</span></span>
        </Link>
      )}

      <DeadlinesDueCard />

      <FirstSteps />

      <ScheduleToggle />

      <Stagger className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StaggerItem>
          <KpiTile id="active" label={tr('dash.activeCases')} value={active} hint={tr('dash.onFile', { n: stats.total })} icon={Scale} spark={past} href="/app/cases/" />
        </StaggerItem>
        <StaggerItem>
          <KpiTile id="today" label={tr('dash.hearingsToday')} value={today.length} hint={tr('dash.acrossCourts')} icon={CalendarDays} href="/app/cause-list/" />
        </StaggerItem>
        <StaggerItem>
          <KpiTile id="week" label={tr('dash.listingsWeek')} value={week.length} hint={tr('dash.next7')} icon={CalendarClock} spark={ahead} />
        </StaggerItem>
        <StaggerItem>
          {showFeeTile ? (
            <KpiTile id="fees" label={tr('dash.feesOutstanding')} value={fees.outstanding} prefix="Rs " hint={tr('dash.ofAgreed', { n: fees.agreed.toLocaleString('en-PK') })} icon={Wallet} />
          ) : (
            <KpiTile id="decided" label={tr('dash.decided')} value={stats.byStatus.decided + stats.byStatus.disposed} hint={tr('dash.closed')} icon={Wallet} />
          )}
        </StaggerItem>
      </Stagger>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr]">
        <TodayHearings rows={today} />
        <UpcomingList cases={week} courts={courts} />
      </div>

      <Card>
        <CardTitle action={<span className="text-xs text-ink-soft">{tr('dash.last30')}</span>}>{tr('dash.workload')}</CardTitle>
        <HearingLoadChart data={load} today={t} />
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.6fr_1fr]">
        <CaseBreakdown stats={stats} courts={courts} />
        {!seeFees ? <AttentionCard cases={cases} /> : feesHidden ? <FeesHiddenCard onShow={() => setHidden('fees', false)} /> : <FeesCard {...fees} onHide={() => setHidden('fees', true)} />}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <ActivityFeed items={activity.filter((a) => seeFees || a.kind !== 'payment').slice(0, 7)} />
        {seeFees ? <AttentionCard cases={cases} /> : null}
      </div>

      <MonthlyReport onMsg={toast.show} className="max-w-3xl" />
      {toast.node}
    </div>
  );
}
