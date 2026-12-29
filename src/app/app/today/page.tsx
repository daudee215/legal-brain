'use client';

import { motion } from 'framer-motion';
import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardCheck, ExternalLink, MessageCircle, Printer, Siren, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { DeadlinesDueCard } from '../../../components/dashboard/DeadlinesDue';
import { AutoCauseListAlert } from '../../../components/causelist/AutoCauseListPanel';
import { useAutoCauseLists } from '../../../components/causelist/useAutoCauseLists';
import { OutcomeDialog } from '../../../components/outcome/OutcomeDialog';
import { PromisesDueCard } from '../../../components/fees/PromisesDueCard';
import { ClientReminders } from '../../../components/reminders/ClientReminders';
import { ExportHearingsButton } from '../../../components/reminders/CalendarButtons';
import { RemindersNudge } from '../../../components/reminders/PhoneReminders';
import { useRole } from '../../../components/shell/RoleProvider';
import { Badge, btn, Card, CardTitle, EmptyState, StatusBadge } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { LockBadge, ScheduleToggle, useSchedule } from '../../../components/ui/Privacy';
import { useToast } from '../../../components/ui/Toast';
import { assignCover, findClashes, overdueCases } from '../../../lib/clashes';
import { addDays, formatDate, formatClock, formatTime, greeting, pktDateKey, pktHour, todayKey, weekday } from '../../../lib/dates';
import { recordedOn } from '../../../lib/nextHearing';
import { nextCourtDay, remindersFor } from '../../../lib/reminders';
import { can } from '../../../lib/permissions';
import { scheduleDb } from '../../../lib/privateSplit';
import { hearingsOn, listCases, listClients, listCourts, listMembers, type HearingRow } from '../../../lib/repo';
import { getDb } from '../../../lib/store';
import { useData } from '../../../lib/useData';
import { useToday } from '../../../lib/useToday';
import { useLang } from '../../../lib/i18n';
import { briefingMessage, waLink } from '../../../lib/whatsapp';
import type { Case, Client, Court, Member } from '../../../types';

const EASE = [0.22, 1, 0.36, 1] as const;

function daysAgo(fromKey: string, toKey: string) {
  return Math.round((Date.parse(toKey) - Date.parse(fromKey)) / 86400000);
}

/** 'today.greet.morning' … for greeting()'s English words. */
const greetKey = (g: string) => `today.greet.${g.split(' ')[1] ?? 'morning'}`;
/** 0 (Sunday) … 6 for a day key. */
const dayIndex = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay();

function HearingCard({ row, i, canEdit, onRecord, members }: { row: HearingRow; i: number; canEdit: boolean; onRecord: () => void; members: Member[] }) {
  const { t } = useLang();
  const { case: c, court, entry } = row;
  const done = recordedOn(c, todayKey());
  const people = members.filter((m) => c.assignedTo.includes(m.id));
  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.06 * i, duration: 0.4, ease: EASE }}
      className="group flex flex-col gap-4 rounded-2xl border border-line bg-paper p-4 transition hover:border-bronze/40 hover:shadow-lg hover:shadow-bronze/5 sm:flex-row sm:items-center sm:p-5"
    >
      <div className="flex shrink-0 items-center gap-3 sm:w-28 sm:flex-col sm:items-start sm:gap-0.5">
        <p className="font-serif text-2xl font-bold tabular-nums">{c.nextHearing ? formatClock(c.nextHearing) : '—'}</p>
        <p className="text-xs font-medium text-bronze">{court.shortName}</p>
        {entry && (
          <p className="text-[11px] text-ink-soft">
            {t('today.ct', { room: entry.courtRoom ?? '', sr: entry.srNo ?? '' })}
          </p>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <Link href={`/app/case/?id=${c.id}`} className="font-medium leading-snug hover:text-bronze">
          {c.title}
        </Link>
        <p className="text-xs text-ink-soft">
          {c.caseNo} · {c.stage}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <StatusBadge status={c.status} />
          <LockBadge item={c} />
          {people.map((m) => (
            <Badge key={m.id}>{m.name}</Badge>
          ))}
          {court.statusUrl && (
            <a href={court.statusUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-bronze hover:underline">
              {t('today.courtSite')} <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>
      {done ? (
        <span className="inline-flex items-center justify-center gap-2 rounded-xl bg-ok/10 px-4 py-3 text-sm font-medium text-ok">
          <CheckCircle2 className="h-5 w-5" /> {t('today.outcomeRecorded')}
        </span>
      ) : canEdit ? (
        <button onClick={onRecord} className={`${btn.primary} px-5 py-3 text-base`}>
          <ClipboardCheck className="h-5 w-5" /> {t('today.recordOutcome')}
        </button>
      ) : null}
    </motion.li>
  );
}

export default function TodayPage() {
  const { member, role } = useRole();
  const toast = useToast();
  const canEdit = can(role, 'cases.edit');
  const [recording, setRecording] = useState<string | null>(null);
  const auto = useAutoCauseLists();
  const schedule = useSchedule();
  const { t: tr } = useLang();
  const day = useToday();

  const data = useData(async () => {
    const t = todayKey();
    const remindDay = nextCourtDay(t);
    // Everything on this page is the schedule: in a Chamber or Firm, the one this person picked.
    const db = schedule.available ? scheduleDb(getDb(), schedule.view, member.id) : getDb();
    const [today, tomorrow, remindRows, cases, courts, clients, members] = await Promise.all([
      hearingsOn(t, db),
      hearingsOn(addDays(t, 1), db),
      hearingsOn(remindDay, db),
      listCases({}, db),
      listCourts(),
      listClients(),
      listMembers(),
    ]);
    return { t, today, tomorrow, remindDay, reminders: remindersFor(remindDay, remindRows, clients), cases, courts, clients, members };
  }, [schedule.available, schedule.view, member.id, day]);

  // Opened from a "client reminders" link: the card is not there yet when the browser looks for it, so go to it once.
  const hasReminders = !!data?.reminders.length;
  const jumped = useRef(false);
  useEffect(() => {
    if (!hasReminders || jumped.current) return;
    jumped.current = true;
    if (window.location.hash === '#reminders') document.getElementById('reminders')?.scrollIntoView();
  }, [hasReminders]);

  if (!data) return <Loading label={tr('today.loading')} />;
  const { t, today, tomorrow, remindDay, reminders, cases, courts, clients, members } = data;
  const canRemind = can(role, 'diary.write');
  // From noon the evening job comes first; in the morning, today's hearings do.
  const remindFirst = pktHour() >= 12;
  // A case the court's newer list no longer has: its client is not told the room and serial number of the earlier one.
  const off = new Set((auto.analysis?.dropped ?? []).filter((d) => d.date === remindDay).map((d) => d.caseId));
  const remindList = reminders.map((r) => (off.has(r.case.id) ? { ...r, courtRoom: undefined, srNo: undefined } : r));
  const remindCard = <ClientReminders dayKey={remindDay} rows={remindList} canSend={canRemind} />;
  const advocates = members.filter((m) => m.role !== 'clerk');
  // Two lawyers with a case each is no clash. One lawyer down for both stays on the page, calmly, once another can go.
  // Clerks and people who have left are not counted: they cannot appear.
  const appearing = cases.map((c) => ({ ...c, assignedTo: c.assignedTo.filter((id) => advocates.some((m) => m.id === id)) }));
  const clashes = findClashes(appearing, courts, t)
    .filter((g) => !g.covered || g.doubleBooked.length > 0)
    .map((g) => ({ ...g, cases: g.cases.map((c) => cases.find((x) => x.id === c.id)!) }));
  const uncovered = clashes.filter((g) => !g.covered).length;
  const overdue = overdueCases(cases, t);
  const pendingToday = today.filter((r) => !recordedOn(r.case, t)).length;
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? id;
  const courtOf = (c: Case): Court | undefined => courts.find((x) => x.id === c.courtId);
  const clientOf = (c: Case): Client | undefined => clients.find((x) => x.id === c.clientId);
  const recordingCase = recording ? cases.find((c) => c.id === recording) : undefined;

  const briefing = briefingMessage(
    t,
    today.map(({ case: c, court, entry }) => ({
      title: c.title,
      caseNo: c.caseNo,
      court: court.shortName,
      time: c.nextHearing ? formatTime(c.nextHearing) : '',
      courtRoom: entry?.courtRoom,
      srNo: entry?.srNo,
    })),
  );

  const summary =
    today.length === 0
      ? tr('today.none')
      : `${today.length === 1 ? tr('today.one') : tr('today.many', { n: today.length })}${pendingToday < today.length ? tr('today.recorded', { n: today.length - pendingToday }) : ''}.`;

  return (
    <div className="space-y-6">
      <section className="relative isolate overflow-hidden rounded-3xl bg-night p-6 text-ivory shadow-xl shadow-night/20 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 -z-10 h-72 w-72 rounded-full bg-bronze/30 blur-3xl" aria-hidden />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-bronze-soft">
              {tr(`today.day.${dayIndex(t)}`, undefined, weekday(t))} · {formatDate(t)}
            </p>
            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: EASE }}
              className="mt-2 text-3xl font-bold text-ivory sm:text-4xl"
            >
              {tr(greetKey(greeting()))}
              {member.name ? `, ${member.name.split(' ')[0]}` : ''}
            </motion.h1>
            <p className="mt-2 text-ivory/75">
              {summary}
              {uncovered > 0 && (uncovered === 1 ? tr('today.clash1') : tr('today.clashN', { n: uncovered }))}
              {overdue.length > 0 && (overdue.length === 1 ? tr('today.overdue1') : tr('today.overdueN', { n: overdue.length }))}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={waLink(null, briefing)} target="_blank" rel="noopener noreferrer" className={btn.bronze}>
              <MessageCircle className="h-4 w-4" /> {tr('today.shareBriefing')}
            </a>
            <ExportHearingsButton className="inline-flex items-center justify-center gap-2 rounded-lg bg-ivory px-4 py-2 text-sm font-medium text-night transition hover:-translate-y-px" />
            <Link
              href="/app/print/day/"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-ivory px-4 py-2 text-sm font-medium text-night transition hover:-translate-y-px"
            >
              <Printer className="h-4 w-4" aria-hidden /> {tr('today.daySheet')}
            </Link>
          </div>
        </div>
      </section>

      <RemindersNudge />

      <ScheduleToggle />

      <AutoCauseListAlert auto={auto} />

      {remindFirst && remindCard}

      <PromisesDueCard />

      {clashes.map((g, gi) => (
        <motion.div
          key={g.cases.map((c) => c.id).join('-')}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 * gi, ease: EASE }}
          className={`rounded-2xl border p-5 ${g.covered ? 'border-line bg-paper' : 'border-danger/40 bg-danger/5'}`}
          role={g.covered ? undefined : 'alert'}
        >
          <div className="flex items-start gap-3">
            {g.covered ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" aria-hidden /> : <Siren className="mt-0.5 h-5 w-5 shrink-0 text-danger" />}
            <div className="min-w-0 flex-1">
              <p className={`font-semibold ${g.covered ? '' : 'text-danger'}`}>
                {tr(g.covered ? 'today.covered' : g.reason === 'city' ? 'today.clashCity' : 'today.clashTime', { n: g.cases.length })}
              </p>
              <p className="text-sm text-ink-soft">
                {g.doubleBooked.length > 0 ? tr('today.cannotBoth', { names: g.doubleBooked.map(name).join(', ') }) : ''}
                {tr(g.covered ? 'today.coveredBody' : 'today.sendCover')}
              </p>
              <ul className="mt-3 space-y-2">
                {g.cases.map((c) => {
                  const free = advocates.filter((m) => !c.assignedTo.includes(m.id) && !g.cases.some((o) => o.id !== c.id && o.assignedTo.includes(m.id) && o.assignedTo.length === 1));
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-paper px-3 py-2.5 text-sm">
                      <span className="w-20 shrink-0 font-semibold tabular-nums">{c.nextHearing ? formatClock(c.nextHearing) : ''}</span>
                      <span className="w-24 shrink-0 text-xs text-bronze">
                        {courtOf(c)?.shortName} · {courtOf(c)?.city}
                      </span>
                      <Link href={`/app/case/?id=${c.id}`} className="min-w-0 flex-1 font-medium hover:text-bronze">
                        {c.title}
                        <span className="block text-xs font-normal text-ink-soft">{c.assignedTo.map(name).join(', ') || tr('today.nobody')}</span>
                      </Link>
                      <LockBadge item={c} />
                      {/* A colleague never sees a private case, so nobody can be sent until it is shared. */}
                      {canEdit && !g.covered && c.private && free.length > 0 && <span className="text-xs text-ink-soft">{tr('today.shareFirst')}</span>}
                      {canEdit &&
                        !g.covered &&
                        !c.private &&
                        free.map((m) => (
                          <button
                            key={m.id}
                            className={`${btn.ghost} px-3 py-1.5 text-xs`}
                            onClick={() => {
                              assignCover(c.id, m.id);
                              toast.show(tr('today.willCover', { name: m.name, title: c.title }));
                            }}
                          >
                            <UserPlus className="h-3.5 w-3.5" /> {tr('today.assignTo', { name: m.name.split(' ')[0] })}
                          </button>
                        ))}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </motion.div>
      ))}

      <DeadlinesDueCard />

      {overdue.length > 0 && (
        <Card className="border-danger/40">
          <CardTitle action={<Badge tone="danger">{overdue.length}</Badge>}>
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-danger" /> {tr('today.overdueTitle')}
            </span>
          </CardTitle>
          <p className="-mt-2 mb-4 text-sm text-ink-soft">{tr('today.overdueBody')}</p>
          <ul className="divide-y divide-line">
            {overdue.map((c) => {
              const was = pktDateKey(c.nextHearing!);
              const d = daysAgo(was, t);
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/app/case/?id=${c.id}`} className="font-medium hover:text-bronze">
                      {c.title}
                    </Link>
                    <p className="text-xs text-ink-soft">
                      {c.caseNo} · {courtOf(c)?.shortName} · {tr('today.listed', { date: formatDate(c.nextHearing!) })}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-danger">{!was ? tr('today.badDate') : d === 1 ? tr('today.yesterday') : tr('today.daysAgo', { n: d })}</span>
                  {canEdit && (
                    <button onClick={() => setRecording(c.id)} className={`${btn.primary} px-3 py-1.5 text-xs`}>
                      <ClipboardCheck className="h-4 w-4" /> {tr('today.recordOutcome')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-xl font-semibold">
          <CalendarClock className="h-5 w-5 text-bronze" /> {tr('today.hearings')}
        </h2>
        {today.length === 0 ? (
          <EmptyState title={tr('today.emptyTitle')} body={tr('today.emptyBody')} />
        ) : (
          <ol className="space-y-3">
            {today.map((r, i) => (
              <HearingCard key={r.case.id} row={r} i={i} canEdit={canEdit} members={members} onRecord={() => setRecording(r.case.id)} />
            ))}
          </ol>
        )}
      </section>

      {!remindFirst && remindCard}

      <Card>
        <CardTitle action={<span className="text-xs text-ink-soft">{formatDate(addDays(t, 1))}</span>}>{tr('today.tomorrow')}</CardTitle>
        {tomorrow.length === 0 ? (
          <p className="text-sm text-ink-soft">{tr('today.tomorrowNone')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {tomorrow.map(({ case: c, court, entry }) => (
              <li key={c.id} className="flex items-center gap-4 py-2.5">
                <span className="w-20 shrink-0 text-sm font-semibold tabular-nums">{c.nextHearing ? formatClock(c.nextHearing) : '—'}</span>
                <div className="min-w-0 flex-1">
                  <Link href={`/app/case/?id=${c.id}`} className="font-medium hover:text-bronze">
                    {c.title}
                  </Link>{' '}
                  <LockBadge item={c} />
                  <p className="text-xs text-ink-soft">
                    {court.shortName} · {c.caseNo}
                    {entry ? tr('today.ctLine', { room: entry.courtRoom ?? '', sr: entry.srNo ?? '' }) : ''}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {recordingCase && (
        <OutcomeDialog c={recordingCase} court={courtOf(recordingCase)} client={clientOf(recordingCase)} onClose={() => setRecording(null)} />
      )}
      {toast.node}
    </div>
  );
}
