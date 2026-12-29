'use client';

import { motion } from 'framer-motion';
import { ArrowLeft, CalendarClock, Clock, ClipboardCheck, Download, ExternalLink, FileText, Gavel, Link2, Loader2, NotebookPen, Pencil, Plus, RotateCcw, UploadCloud, Users, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CaseFormModal } from '../../../components/cases/CaseForm';
import { WorkLog } from '../../../components/cases/WorkLog';
import { HearingEditModal } from '../../../components/cases/HearingForm';
import { ClientFormModal } from '../../../components/clients/ClientForm';
import { DiaryEditModal } from '../../../components/diary/DiaryEdit';
import { AgreedFeeModal, PaymentEditModal } from '../../../components/fees/PaymentEdit';
import { iconBtnCls } from '../../../components/ui/Modal';
import type { DiaryEntry, FeePayment, Hearing } from '../../../types';
import { OutcomeDialog } from '../../../components/outcome/OutcomeDialog';
import { StatusLinkDialog } from '../../../components/cases/StatusLinkDialog';
import { useLang } from '../../../lib/i18n';
import { caseStatusLink } from '../../../lib/courtStatusLinks';
import { DeadlinesForCase } from '../../../components/deadlines/DeadlinesForCase';
import { ExpensesPanel } from '../../../components/fees/ExpensesPanel';
import { PaymentForm } from '../../../components/fees/PaymentForm';
import { PromisedPayments } from '../../../components/fees/PromisedPayments';
import { hasFile, UploadBadge, useDocFile } from '../../../components/docs/DocFiles';
import { ScanButton } from '../../../components/docs/ScanToPdf';
import { CaseStatusButton, FeeReceiptButton, HearingPrepButton, StatusSheetLink } from '../../../components/pdf/PdfButtons';
import { CaseCalendarButton } from '../../../components/reminders/CalendarButtons';
import { usePageTitle } from '../../../components/shell/PageTitle';
import { useRole } from '../../../components/shell/RoleProvider';
import { Badge, btn, Card, CardTitle, EmptyState, StatusBadge } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { LockBadge } from '../../../components/ui/Privacy';
import { useToast } from '../../../components/ui/Toast';
import { formatDate, formatClock, pktDateKey, todayKey } from '../../../lib/dates';
import { tooBigMessage } from '../../../lib/cloud/storage';
import { uploadDocument } from '../../../lib/docText';
import { pkr } from '../../../lib/money';
import { isClosed } from '../../../lib/nextHearing';
import { can } from '../../../lib/permissions';
import { getMode } from '../../../lib/store';
import { getCase, getClient, getCourt, getFeeLedger, snapshot, type Snapshot } from '../../../lib/repo';
import { useData } from '../../../lib/useData';

type Tab = 'overview' | 'hearings' | 'documents' | 'notes' | 'work' | 'fees';

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
}

function CaseDetailBody({ id, db }: { id: string; db: Snapshot }) {
  const { role, member, cloud } = useRole();
  const { t: tr } = useLang();
  const [sharing, setSharing] = useState(false);
  const toast = useToast();
  const seeFees = can(role, 'billing');
  const canUpload = can(role, 'documents.upload');
  const files = useDocFile(toast);
  const [upBusy, setUpBusy] = useState<string | null>(null);
  const [upErr, setUpErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [paying, setPaying] = useState(false);
  const [payFor, setPayFor] = useState<{ id: string; amount: number; note: string } | null>(null);
  const [recording, setRecording] = useState(false);
  const [editingCase, setEditingCase] = useState<false | 'edit' | 'reopen'>(false);
  const [editingClient, setEditingClient] = useState(false);
  // The entry itself, as it was when its form was opened: its place in the list can change while the form is open.
  const [editHearing, setEditHearing] = useState<{ h: Hearing; i: number } | null>(null);
  const [editPayment, setEditPayment] = useState<{ p: FeePayment; i: number } | null>(null);
  const [editingFee, setEditingFee] = useState(false);
  const [editNote, setEditNote] = useState<DiaryEntry | null>(null);
  const canEditCase = can(role, 'cases.edit');
  const canWriteDiary = can(role, 'diary.write');
  const done = (m: string) => {
    setEditingCase(false);
    setEditingClient(false);
    setEditHearing(null);
    setEditPayment(null);
    setEditingFee(false);
    setEditNote(null);
    toast.show(m);
  };
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (t && ['overview', 'hearings', 'documents', 'notes', 'work', 'fees'].includes(t)) setTab(t);
  }, []);

  const data = useData(async () => {
    const c = await getCase(id);
    if (!c) return { c: undefined } as const;
    return { c, court: await getCourt(c.courtId), client: await getClient(c.clientId), fee: await getFeeLedger(c.id) };
  }, [id]);
  usePageTitle(data?.c?.title);

  if (!data) return <Loading />;
  const { c } = data;
  if (!c) return <EmptyState title={tr('case.notFound')} action={<Link href="/app/cases/">{tr('case.back')}</Link>} />;
  const { court, client, fee } = data;
  const docs = db.docs.filter((d) => d.caseId === c.id);
  const inCloud = getMode() === 'cloud';
  const isPrivate = !!c.private;

  async function addFiles(list: File[]) {
    setUpErr(null);
    const errors: string[] = [];
    let pending = 0;
    let done = 0;
    for (const [i, f] of list.entries()) {
      const big = tooBigMessage(f);
      if (big) {
        errors.push(big);
        continue;
      }
      const label = `${tr(inCloud ? 'case.uploading' : 'case.saving', { name: f.name })}${list.length > 1 ? tr('case.ofN', { i: i + 1, n: list.length }) : ''}`;
      setUpBusy(`${label}…`);
      try {
        const r = await uploadDocument(f, { folder: 'Pleadings', caseId: id, uploadedBy: member.id }, (p) => setUpBusy(`${label} · ${Math.round(p * 100)}%`));
        done++;
        if (r.shared === 'pending') pending++;
      } catch (e) {
        errors.push(e instanceof Error ? e.message : tr('case.couldNotSave', { name: f.name }));
      }
    }
    setUpBusy(null);
    if (errors.length) setUpErr(errors.join(' '));
    if (done) toast.show(tr(pending ? 'case.savedPending' : !inCloud ? 'case.savedFile' : isPrivate ? 'case.savedPrivate' : 'case.savedShared'));
  }
  const notes = db.diary.filter((d) => d.caseId === c.id).sort((a, b) => (a.date < b.date ? 1 : -1));
  const members = db.chamber.members.filter((m) => c.assignedTo.includes(m.id));
  // Newest first, each keeping its place in `c.hearings` so a correction targets the right entry.
  const hearingRows = c.hearings.map((h, i) => ({ h, i })).sort((a, b) => (a.h.date < b.h.date ? 1 : -1));
  const hearings = hearingRows.map((r) => r.h);
  const hearingDays = hearings.map((h) => pktDateKey(h.date));
  const today = todayKey();
  const nextDay = pktDateKey(c.nextHearing ?? '');
  const daysToNext = nextDay ? daysBetween(today, nextDay) : null;
  const filedDay = c.filedOnUnknown ? '' : pktDateKey(c.filedOn);

  const tabs: { key: Tab; label: string; count?: number; icon: typeof Gavel }[] = [
    { key: 'overview', label: tr('case.tab.overview'), icon: Gavel },
    { key: 'hearings', label: tr('case.tab.hearings'), count: hearings.length, icon: CalendarClock },
    { key: 'documents', label: tr('case.tab.documents'), count: docs.length, icon: FileText },
    { key: 'notes', label: tr('case.tab.notes'), count: notes.length, icon: NotebookPen },
    { key: 'work', label: tr('work.tab'), count: c.work?.length || undefined, icon: Clock },
    ...(seeFees ? [{ key: 'fees' as Tab, label: tr('case.tab.fees'), icon: Wallet }] : []),
  ];
  const active = tabs.some((t) => t.key === tab) ? tab : 'overview';

  return (
    <div className="space-y-6">
      <Link href="/app/cases/" className="group inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5 rtl:rotate-180 rtl:group-hover:translate-x-0.5" /> {tr('case.allCases')}
      </Link>

      <section className="relative isolate overflow-hidden rounded-3xl bg-night p-6 text-ivory shadow-xl shadow-night/20 sm:p-8">
        <div className="pointer-events-none absolute -right-20 -top-20 -z-10 h-72 w-72 rounded-full bg-bronze/25 blur-3xl" aria-hidden />
        <div className="flex flex-wrap items-center gap-2">
          {/* On the dark header each badge sits on a pill of its own, to keep its contrast. */}
          <span className="inline-flex rounded-full bg-ivory dark:bg-paper">
            <StatusBadge status={c.status} />
          </span>
          <span className="inline-flex rounded-full bg-ivory dark:bg-paper">
            <Badge tone="bronze">{tr(`cat.${c.category}`, undefined, c.category)}</Badge>
          </span>
          <span className="inline-flex rounded-full bg-ivory empty:hidden dark:bg-paper">
            <LockBadge item={c} />
          </span>
          <span className="font-mono text-sm text-ivory/60">{c.caseNo}</span>
          {c.fileNo && <span className="rounded-full border border-white/15 px-2 py-0.5 font-mono text-xs text-ivory/70">{tr('file.no', { no: c.fileNo })}</span>}
        </div>
        <h1 className="mt-3 text-2xl font-bold text-ivory sm:text-3xl">{c.title}</h1>
        <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-ivory/50">{tr('case.court')}</dt>
            <dd>{court?.name}</dd>
          </div>
          <div>
            <dt className="text-ivory/50">{tr('case.judge')}</dt>
            <dd>{c.judge}</dd>
          </div>
          <div>
            <dt className="text-ivory/50">{tr('case.stage')}</dt>
            <dd>{c.stage}</dd>
          </div>
          <div>
            <dt className="text-ivory/50">{tr('case.next')}</dt>
            <dd className="font-semibold text-bronze-soft">{!c.nextHearing ? tr('case.notFixed') : nextDay ? `${formatDate(c.nextHearing)}, ${formatClock(c.nextHearing)}` : tr('case.badDate')}</dd>
          </div>
        </dl>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {canEditCase && !isClosed(c) && (
            <button
              onClick={() => setRecording(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-bronze px-4 py-2 text-sm font-medium text-ivory dark:text-paper shadow-sm shadow-bronze/30 transition hover:-translate-y-0.5 hover:bg-bronze/90"
            >
              <ClipboardCheck className="h-4 w-4" /> {tr('case.recordOutcome')}
            </button>
          )}
          {canEditCase && isClosed(c) && (
            <button
              type="button"
              onClick={() => setEditingCase('reopen')}
              className="inline-flex items-center gap-2 rounded-lg bg-bronze px-4 py-2 text-sm font-medium text-ivory dark:text-paper shadow-sm shadow-bronze/30 transition hover:-translate-y-0.5 hover:bg-bronze/90"
            >
              <RotateCcw className="h-4 w-4" aria-hidden /> {tr('case.reopen')}
            </button>
          )}
          {canEditCase && (
            <button
              type="button"
              onClick={() => setEditingCase('edit')}
              aria-label={tr('edit.case.editAria', { title: c.title }, `Edit case ${c.title}`)}
              className="inline-flex items-center gap-2 rounded-lg bg-ivory px-4 py-2 text-sm font-medium text-night transition hover:-translate-y-0.5"
            >
              <Pencil className="h-4 w-4" aria-hidden /> {tr('edit.case.button', undefined, 'Edit case')}
            </button>
          )}
          {court && (
            <a
              href={caseStatusLink(court.id, c.caseNo)?.href ?? court.statusUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={caseStatusLink(court.id, c.caseNo) ? tr('case.statusTitle') : undefined}
              className="inline-flex items-center gap-2 rounded-lg bg-ivory px-4 py-2 text-sm font-medium text-night transition hover:-translate-y-0.5"
            >
              {caseStatusLink(court.id, c.caseNo) ? tr(`case.statusLink.${court.id}`, undefined, caseStatusLink(court.id, c.caseNo)!.label) : tr('case.checkOn', { court: court.shortName })} <ExternalLink className="h-4 w-4" />
            </a>
          )}
          {cloud && can(role, 'cases.edit') && (
            <button
              type="button"
              onClick={() => setSharing(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-ivory px-4 py-2 text-sm font-medium text-night transition hover:-translate-y-0.5"
            >
              <Link2 className="h-4 w-4" /> {tr('status.link.button')}
            </button>
          )}
          {daysToNext !== null && daysToNext >= 0 && (
            <CaseCalendarButton c={c} className="inline-flex items-center gap-2 rounded-lg bg-ivory px-4 py-2 text-sm font-medium text-night transition hover:-translate-y-0.5" />
          )}
          {daysToNext !== null && daysToNext >= 0 && (
            <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-ivory/80">
              {daysToNext === 0 ? tr('case.listedToday') : daysToNext === 1 ? tr('case.listedTomorrow') : tr('case.listedIn', { n: daysToNext })}
            </span>
          )}
          <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-ivory/80">
            {filedDay ? tr('case.sinceFiling', { n: daysBetween(filedDay, today) }) : tr('case.noFiledOn')}
          </span>
        </div>
      </section>

      <div className="scrollbar-thin -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        <div role="tablist" aria-label={tr('case.sections')} className="flex w-max gap-1 rounded-xl border border-line bg-paper p-1 text-sm">
          {tabs.map((t) => {
            const Icon = t.icon;
            const on = active === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={on}
                onClick={() => setTab(t.key)}
                className={`relative inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition ${on ? 'text-ivory' : 'text-ink-soft hover:text-ink'}`}
              >
                {on && <motion.span layoutId="case-tab" className="absolute inset-0 rounded-lg bg-night" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <Icon className="relative h-4 w-4" />
                <span className="relative">{t.label}</span>
                {t.count !== undefined && (
                  <span className={`relative rounded-full px-1.5 text-[10px] font-semibold tabular-nums ${on ? 'bg-white/15' : 'bg-line'}`}>{t.count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <motion.div key={active} role="tabpanel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        {active === 'overview' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
            <div className="space-y-6">
              {/* A case opened again keeps its earlier result on record, but it is no longer the result. */}
              {c.result && isClosed(c) && (
                <Card className="border-ok/40 bg-ok/5">
                  <CardTitle>{tr('case.result')}</CardTitle>
                  <p>{c.result}</p>
                </Card>
              )}
              <Card>
                <CardTitle action={<button onClick={() => setTab('hearings')} className="text-sm text-bronze hover:underline">{tr('case.allHearings')}</button>}>{tr('case.latest')}</CardTitle>
                {hearings[0] ? (
                  <div>
                    <p className="text-sm font-semibold">{formatDate(hearings[0].date)}</p>
                    <p className="mt-1 font-reading">{hearings[0].proceedings}</p>
                    {hearings[0].nextDate && <p className="mt-2 text-xs text-ink-soft">{tr('case.adjournedTo', { date: formatDate(hearings[0].nextDate) })}</p>}
                  </div>
                ) : (
                  <EmptyState title={tr('case.noHearings')} />
                )}
              </Card>
              {notes[0] && (
                <Card>
                  <CardTitle action={<button onClick={() => setTab('notes')} className="text-sm text-bronze hover:underline">{tr('case.allNotes')}</button>}>{tr('case.latestNote')}</CardTitle>
                  <p>{notes[0].text}</p>
                  <p className="mt-1 text-xs text-ink-soft">{formatDate(notes[0].date)}</p>
                </Card>
              )}
              <DeadlinesForCase caseId={c.id} />
            </div>
            <Card>
              <CardTitle
                action={
                  client && canEditCase ? (
                    <button
                      type="button"
                      className={iconBtnCls}
                      aria-label={tr('edit.client.editAria', { name: client.name }, `Edit client ${client.name}`)}
                      title={tr('edit.edit', undefined, 'Edit')}
                      onClick={() => setEditingClient(true)}
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                    </button>
                  ) : undefined
                }
              >
                {tr('case.client')}
              </CardTitle>
              {client ? (
                <div className="flex items-start gap-3 text-sm">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-bronze/15 font-semibold text-bronze">
                    {client.name
                      .split(' ')
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                  <div>
                    <p className="font-medium">{client.name}</p>
                    <p className="text-ink-soft">
                      <bdi dir="ltr">{client.phone}</bdi>
                    </p>
                    <p className="text-ink-soft">
                      <bdi dir="ltr">{client.cnicMasked}</bdi> · {client.city}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-ink-soft">{tr('case.noClient')}</p>
              )}
              <p className="mt-5 flex items-center gap-1.5 text-xs uppercase tracking-wide text-ink-soft">
                <Users className="h-3.5 w-3.5" /> {tr('case.assigned')}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {members.map((m) => (
                  <Badge key={m.id}>{m.name}</Badge>
                ))}
              </div>
              <p className="mt-5 text-xs text-ink-soft">{filedDay ? tr('case.filedOn', { date: formatDate(filedDay) }) : tr('case.noFiledOn')}</p>
              <p className="mt-5 text-xs uppercase tracking-wide text-ink-soft">{tr('case.shareClient')}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <StatusSheetLink caseId={c.id} />
                <CaseStatusButton caseId={c.id} className={btn.ghost} />
                <HearingPrepButton caseId={c.id} className={btn.ghost} withFee={seeFees} />
              </div>
            </Card>
          </div>
        )}

        {active === 'hearings' && (
          <Card>
            <CardTitle>{tr('case.history')}</CardTitle>
            {hearings.length === 0 ? (
              <EmptyState title={tr('case.noHearings')} />
            ) : (
              <ol className="relative space-y-6 border-l-2 border-line pl-6">
                {c.nextHearing && !isClosed(c) && nextDay >= today && (
                  <li className="relative">
                    <span className="absolute -left-[31px] top-1 h-3.5 w-3.5 rounded-full border-2 border-paper bg-bronze ring-4 ring-bronze/20" />
                    <p className="text-sm font-semibold text-bronze">
                      {formatDate(c.nextHearing)} · {formatClock(c.nextHearing)} — {tr('case.upcoming')}
                    </p>
                    <p className="text-sm text-ink-soft">{c.stage}</p>
                  </li>
                )}
                {hearingRows.map(({ h, i: at }, i) => (
                  <motion.li key={`${at}-${h.date}`} className="relative" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                    <span className="absolute -left-[31px] top-1 h-3.5 w-3.5 rounded-full border-2 border-paper bg-ink-soft" />
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">
                          {formatDate(h.date)}
                          {hearingDays[i] && hearingDays.indexOf(hearingDays[i]) !== hearingDays.lastIndexOf(hearingDays[i]) && (
                            <span className="ms-2 text-xs font-normal text-ink-soft">{tr('case.sameDay')}</span>
                          )}
                        </p>
                        <p className="font-reading text-sm">{h.proceedings}</p>
                        {h.nextDate && <p className="text-xs text-ink-soft">{tr('case.nextDate', { date: formatDate(h.nextDate) })}</p>}
                      </div>
                      {canEditCase && (
                        <button
                          type="button"
                          className={`${iconBtnCls} shrink-0`}
                          aria-label={tr('edit.hearing.editAria', { date: formatDate(h.date) }, `Correct hearing of ${formatDate(h.date)}`)}
                          title={tr('edit.hearing.title', undefined, 'Correct hearing')}
                          onClick={() => setEditHearing({ h, i: at })}
                        >
                          <Pencil className="h-4 w-4" aria-hidden />
                        </button>
                      )}
                    </div>
                  </motion.li>
                ))}
              </ol>
            )}
          </Card>
        )}

        {active === 'documents' && (
          <Card>
            <CardTitle
              action={
                <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                  <ScanButton caseId={id} onSaved={toast.show} />
                  {canUpload && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-bronze hover:underline">
                      <UploadCloud className="h-4 w-4" aria-hidden /> {tr('case.upload')}
                      <input
                        type="file"
                        multiple
                        className="sr-only"
                        aria-label={tr('case.uploadAria')}
                        disabled={!!upBusy}
                        onChange={(e) => {
                          void addFiles(Array.from(e.target.files ?? []));
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                  <Link href="/app/documents/" className="text-sm text-bronze hover:underline">
                    {tr('case.openDocs')}
                  </Link>
                </span>
              }
            >
              {tr('case.files')}
            </CardTitle>
            {upBusy && (
              <p className="mb-3 inline-flex items-center gap-2 text-sm text-ink-soft" role="status">
                <Loader2 className="h-4 w-4 animate-spin text-bronze" aria-hidden /> {upBusy}
              </p>
            )}
            {upErr && <p className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{upErr}</p>}
            {docs.length === 0 ? (
              <EmptyState title={tr('case.noFiles')} body={tr('case.noFilesBody')} />
            ) : (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {docs.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 rounded-xl border border-line p-3 transition hover:border-bronze/40">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-bronze/10 text-bronze">
                      <FileText className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{d.name}</span>
                      <span className="text-xs text-ink-soft">
                        {d.folder} · {d.sizeKb >= 1024 ? `${(d.sizeKb / 1024).toFixed(1)} MB` : `${d.sizeKb} KB`} · {formatDate(d.uploadedOn)}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 empty:hidden">
                        <LockBadge item={d} db={db} />
                        <UploadBadge doc={d} />
                      </span>
                    </span>
                    {hasFile(d) && (
                      <span className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          className="rounded-lg p-1.5 text-ink-soft transition hover:bg-line/50 hover:text-ink"
                          onClick={() => void files.open(d)}
                          aria-label={tr('case.openName', { name: d.name })}
                          title={tr('case.open')}
                        >
                          {files.fetching === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          className="rounded-lg p-1.5 text-ink-soft transition hover:bg-line/50 hover:text-ink"
                          onClick={() => void files.download(d)}
                          aria-label={tr('case.downloadName', { name: d.name })}
                          title={tr('case.download')}
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {active === 'notes' && (
          <Card>
            <CardTitle action={<Link href="/app/diary/" className="text-sm text-bronze hover:underline">{tr('case.diary')}</Link>}>{tr('case.notes')}</CardTitle>
            {notes.length === 0 ? (
              <EmptyState title={tr('case.noNotes')} />
            ) : (
              <ul className="space-y-4">
                {notes.map((n) => (
                  <li key={n.id} className="flex gap-3">
                    <NotebookPen className="mt-0.5 h-4 w-4 shrink-0 text-bronze" />
                    <div className="min-w-0 flex-1">
                      <p>{n.text}</p>
                      <p className="text-xs text-ink-soft">
                        <LockBadge item={n} db={db} />{' '}
                        {formatDate(n.date)} · {db.chamber.members.find((m) => m.id === n.authorId)?.name}
                      </p>
                    </div>
                    {canWriteDiary && (
                      <button
                        type="button"
                        className={`${iconBtnCls} self-start`}
                        aria-label={tr('edit.diary.editAria', { date: formatDate(n.date) }, `Edit note of ${formatDate(n.date)}`)}
                        title={tr('edit.edit', undefined, 'Edit')}
                        onClick={() => setEditNote(n)}
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {active === 'work' && <WorkLog c={c} members={db.chamber.members} canEdit={canEditCase} />}

        {active === 'fees' && seeFees && (
          <Card>
            <CardTitle
              action={
                <span className="flex flex-wrap justify-end gap-2">
                  <button className={btn.ghost} onClick={() => setEditingFee(true)}>
                    <Pencil className="h-4 w-4" aria-hidden /> {tr('edit.fee.button', undefined, 'Edit agreed fee')}
                  </button>
                  <button className={btn.primary} onClick={() => { setPayFor(null); setPaying((v) => !v); }} aria-expanded={paying}>
                    <Plus className="h-4 w-4" /> {tr('case.recordPayment')}
                  </button>
                </span>
              }
            >
              {tr('case.fees')}
            </CardTitle>
            {paying && (
              <PaymentForm
                key={payFor?.id ?? 'new'}
                caseId={c.id}
                agreed={fee?.agreed}
                initialAmount={payFor?.amount}
                initialNote={payFor?.note}
                promiseId={payFor?.id}
                onDone={(m) => {
                  setPaying(false);
                  setPayFor(null);
                  toast.show(m);
                }}
              />
            )}
            {!fee ? (
              <EmptyState title={tr('case.noFee')} body={tr('case.noFeeBody')} />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {[
                    [tr('case.agreed'), fee.agreed, ''],
                    [tr('case.received'), fee.received, 'text-ok'],
                    [tr('case.outstanding'), fee.outstanding, fee.outstanding ? 'text-danger' : 'text-ok'],
                  ].map(([label, v, cls]) => (
                    <div key={label as string} className="rounded-xl border border-line bg-cream/50 p-4">
                      <p className="text-xs uppercase tracking-wide text-ink-soft">{label}</p>
                      <p className={`mt-1 font-serif text-2xl font-bold ${cls}`}>{pkr(v as number)}</p>
                    </div>
                  ))}
                </div>
                {fee.agreed > 0 ? (
                  <div className="mt-5">
                    <div className="mb-1 flex justify-between text-xs text-ink-soft">
                      <span>{tr('case.collected')}</span>
                      <span className="tabular-nums">{Math.round((fee.received / fee.agreed) * 100)}%</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-line/60">
                      <motion.div
                        className="h-full rounded-full bg-bronze"
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, (fee.received / fee.agreed) * 100)}%` }}
                        transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="mt-5 text-xs text-ink-soft">{tr('case.noAgreed')}</p>
                )}
                <h3 className="mb-2 mt-6 font-sans text-xs font-semibold uppercase tracking-wide text-ink-soft">{tr('case.payments')}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-ink-soft">
                        <th className="py-2 font-medium">{tr('case.date')}</th>
                        <th className="py-2 font-medium">{tr('case.mode')}</th>
                        <th className="py-2 font-medium">{tr('case.note')}</th>
                        <th className="py-2 text-right font-medium">{tr('case.amount')}</th>
                        <th className="py-2 text-right font-medium"><span className="sr-only">{tr('case.receipt')}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {fee.payments
                        .map((p, i) => ({ p, i }))
                        .sort((a, b) => (a.p.date < b.p.date ? 1 : -1))
                        .map(({ p, i }) => (
                          <tr key={i} className="border-b border-line/60">
                            <td className="whitespace-nowrap py-2.5">{formatDate(p.date)}</td>
                            <td className="py-2.5">{tr(`munshi.mode.${p.mode}`, undefined, p.mode)}</td>
                            <td className="py-2.5 text-ink-soft">{p.note ?? '—'}</td>
                            <td className="py-2.5 text-right font-medium tabular-nums">{pkr(p.amount)}</td>
                            <td className="whitespace-nowrap py-2.5 pl-3 text-right">
                              <span className="inline-flex items-center gap-2">
                                <FeeReceiptButton caseId={c.id} paymentIndex={i} className="text-xs font-medium text-bronze hover:underline" />
                                <button
                                  type="button"
                                  className={iconBtnCls}
                                  aria-label={tr('edit.payment.editAria', { amount: pkr(p.amount), date: formatDate(p.date) }, `Edit payment of ${pkr(p.amount)} on ${formatDate(p.date)}`)}
                                  title={tr('edit.edit', undefined, 'Edit')}
                                  onClick={() => setEditPayment({ p, i })}
                                >
                                  <Pencil className="h-3.5 w-3.5" aria-hidden />
                                </button>
                              </span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        )}
        {active === 'fees' && seeFees && (
          <div className="mt-6">
            <PromisedPayments
              caseId={c.id}
              promises={fee?.promises}
              client={client}
              caseTitle={c.title}
              caseNo={c.caseNo}
              chamberName={db.chamber.name}
              notify={toast.show}
              onMarkReceived={(p, note) => {
                setPayFor({ id: p.id, amount: p.amount, note });
                setPaying(true);
                setTimeout(() => document.getElementById('payment-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
              }}
            />
          </div>
        )}
        {active === 'fees' && seeFees && (
          <div className="mt-6">
            <ExpensesPanel caseId={c.id} />
          </div>
        )}
      </motion.div>
      {recording && <OutcomeDialog c={c} court={court} client={client} onClose={() => setRecording(false)} />}
      {editingCase && (
        <CaseFormModal
          initial={c}
          reopen={editingCase === 'reopen'}
          courts={db.courts}
          clients={db.clients}
          members={db.chamber.members}
          onClose={() => setEditingCase(false)}
          onSaved={(x, reopened) => done(tr(reopened ? 'edit.case.reopened' : 'edit.case.saved', { title: x.title }, `Saved changes to “${x.title}”`))}
        />
      )}
      {editingClient && client && (
        <ClientFormModal client={client} caseCount={db.cases.filter((x) => x.clientId === client.id).length} onClose={() => setEditingClient(false)} onDone={done} />
      )}
      {editHearing && (
        <HearingEditModal caseId={c.id} index={editHearing.i} hearing={editHearing.h} onClose={() => setEditHearing(null)} onDone={done} />
      )}
      {editNote && <DiaryEditModal entry={editNote} cases={db.cases} onClose={() => setEditNote(null)} onDone={done} />}
      {seeFees && editingFee && <AgreedFeeModal caseId={c.id} agreed={fee?.agreed} onClose={() => setEditingFee(false)} onDone={done} />}
      {seeFees && editPayment && (
        <PaymentEditModal caseId={c.id} index={editPayment.i} payment={editPayment.p} onClose={() => setEditPayment(null)} onDone={done} />
      )}
      {sharing && cloud && (
        <StatusLinkDialog
          chamberId={db.chamber.id}
          chamberName={db.chamber.name}
          caseId={c.id}
          caseTitle={c.title}
          clientPhone={client?.phone}
          clientLang={client?.msgLang}
          notify={toast.show}
          onClose={() => setSharing(false)}
        />
      )}
      {toast.node}
    </div>
  );
}

export function CaseDetail({ id }: { id: string }) {
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  return <CaseDetailBody id={id} db={db} />;
}
