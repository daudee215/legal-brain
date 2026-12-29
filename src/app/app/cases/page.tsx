'use client';

import { Kanban, Pencil, Plus, Rows3 } from 'lucide-react';
import { CaseFormModal } from '../../../components/cases/CaseForm';
import { KanbanBoard } from '../../../components/cases/KanbanBoard';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Suspense, useEffect, useState } from 'react';
import { useRole } from '../../../components/shell/RoleProvider';
import { btn, DataTable, EmptyState, inputCls, PageHeader, StatusBadge } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { LockBadge } from '../../../components/ui/Privacy';
import { useToast } from '../../../components/ui/Toast';
import { formatDate, pktDateKey, todayKey } from '../../../lib/dates';
import { useLang } from '../../../lib/i18n';
import { CourtOptions } from '../../../components/cases/CourtOptions';
import { numberOldCases, updateCase } from '../../../lib/mutations';
import { isClosed } from '../../../lib/nextHearing';
import { can } from '../../../lib/permissions';
import { listCases, listClients, listCourts, listMembers, type CaseFilter } from '../../../lib/repo';
import { getDb } from '../../../lib/store';

const listCasesNow = (id: string) => getDb().cases.find((c) => c.id === id)?.fileNo;
import { useData } from '../../../lib/useData';
import { CASE_CATEGORIES, CASE_STATUSES, type Case, type CaseCategory, type CaseStatus } from '../../../types';

/** Rows drawn at first, and added by each "Show more": thousands at once make the page and the search box freeze. */
const ROWS = 100;

function Tabs() {
  const { t } = useLang();
  return (
    <div className="mb-5 flex gap-1 rounded-xl border border-line bg-paper p-1 text-sm sm:w-fit">
      <span className="flex-1 rounded-lg bg-night px-4 py-1.5 text-center text-ivory">{t('cases.cases')}</span>
      <Link href="/app/clients/" className="flex-1 rounded-lg px-4 py-1.5 text-center hover:bg-line/50">
        {t('cases.clients')}
      </Link>
    </div>
  );
}

function CasesInner() {
  const params = useSearchParams();
  const router = useRouter();
  const { role } = useRole();
  const toast = useToast();
  const { t } = useLang();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Case | null>(null);
  const canEdit = can(role, 'cases.edit');
  const [view, setViewState] = useState<'table' | 'board'>('table');
  useEffect(() => {
    try {
      if (window.localStorage.getItem('lb.casesView') === 'board') setViewState('board');
    } catch {
      /* ignore */
    }
  }, []);
  const setView = (v: 'table' | 'board') => {
    setViewState(v);
    try {
      window.localStorage.setItem('lb.casesView', v);
    } catch {
      /* ignore */
    }
  };
  const urlQ = params.get('q') ?? '';
  const [f, setF] = useState<CaseFilter>({ q: urlQ });
  useEffect(() => {
    setF((prev) => ({ ...prev, q: urlQ }));
  }, [urlQ]);

  const [most, setMost] = useState(ROWS);
  useEffect(() => setMost(ROWS), [f]);

  const data = useData(async () => {
    const [courts, clients] = [await listCourts(), await listClients()];
    return {
      rows: await listCases(f),
      courts,
      clients,
      members: await listMembers(),
      courtName: new Map(courts.map((x) => [x.id, x.shortName])),
      clientName: new Map(clients.map((x) => [x.id, x.name])),
    };
  }, [f.q, f.status, f.category, f.courtId]);

  return (
    <>
      <PageHeader
        title={t('cases.title')}
        subtitle={t('cases.subtitle')}
        actions={
          can(role, 'cases.edit') ? (
            <button className={btn.primary} onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> {t('cases.add')}
            </button>
          ) : undefined
        }
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Tabs />
        <div className="mb-5 flex gap-1 rounded-xl border border-line bg-paper p-1 text-sm" role="group" aria-label={t('cases.view')}>
          {([['table', t('cases.table'), Rows3], ['board', t('cases.board'), Kanban]] as const).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${view === v ? 'text-ivory' : 'text-ink-soft hover:text-ink'}`}
            >
              {view === v && <motion.span layoutId="case-view" className="absolute inset-0 rounded-lg bg-night" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <Icon className="relative h-4 w-4" />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input
          className={inputCls}
          placeholder={t('cases.search')}
          aria-label={t('cases.searchAria')}
          value={f.q ?? ''}
          onChange={(e) => setF({ ...f, q: e.target.value })}
        />
        <select className={inputCls} aria-label={t('cases.status')} value={f.status ?? ''} onChange={(e) => setF({ ...f, status: (e.target.value || undefined) as CaseStatus })}>
          <option value="">{t('cases.allStatuses')}</option>
          {CASE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`, undefined, s[0].toUpperCase() + s.slice(1))}
            </option>
          ))}
        </select>
        <select className={inputCls} aria-label={t('cases.category')} value={f.category ?? ''} onChange={(e) => setF({ ...f, category: (e.target.value || undefined) as CaseCategory })}>
          <option value="">{t('cases.allCategories')}</option>
          {CASE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`cat.${c}`, undefined, c)}
            </option>
          ))}
        </select>
        <select className={inputCls} aria-label={t('cases.court')} value={f.courtId ?? ''} onChange={(e) => setF({ ...f, courtId: e.target.value || undefined })}>
          <option value="">{t('cases.allCourts')}</option>
          <CourtOptions courts={data?.courts ?? []} />
        </select>
      </div>
      {data && role === 'senior' && !f.q && !f.status && !f.category && !f.courtId && data.rows.some((c) => !c.fileNo) && (
        <button
          type="button"
          className="mb-4 text-sm text-bronze hover:underline"
          onClick={() => {
            const n = numberOldCases();
            const first = data.rows.find((c) => !c.fileNo);
            const no = first ? (listCasesNow(first.id) ?? '') : '';
            toast.show(n === 1 ? t('file.numberedOne', { no }) : t('file.numbered', { n, no }));
          }}
        >
          {((n) => (n === 1 ? t('file.numberOldOne') : t('file.numberOld', { n })))(data.rows.filter((c) => !c.fileNo).length)}
        </button>
      )}
      {!data ? (
        <Loading />
      ) : view === 'board' ? (
        <KanbanBoard
          rows={data.rows}
          courts={data.courts}
          clients={data.clients}
          canEdit={can(role, 'cases.edit')}
          onMove={(c, to) => {
            const status = t(`status.${to}`, undefined, to);
            // Closing a case takes its next hearing off, so a card dropped by mistake is asked about first.
            const waiting = isClosed({ status: to }) && !isClosed(c) && !!c.nextHearing && pktDateKey(c.nextHearing) >= todayKey();
            if (waiting && !window.confirm(t('cases.closeAsk', { title: c.title, date: formatDate(c.nextHearing!), to: status }))) return false;
            updateCase(c.id, { status: to });
            toast.show(t('cases.moved', { title: c.title, to: status }));
          }}
        />
      ) : (
        <DataTable
          rows={data.rows.slice(0, most)}
          rowKey={(c) => c.id}
          empty={<EmptyState title={t('cases.none')} body={t('cases.noneBody')} />}
          columns={[
            {
              header: t('cases.caseNo'),
              cell: (c) => (
                <div className="whitespace-nowrap text-ink-soft">
                  {c.caseNo}
                  {c.fileNo && <p className="font-mono text-[11px] text-ink-soft/80">{t('file.no', { no: c.fileNo })}</p>}
                </div>
              ),
            },
            {
              header: t('cases.titleCol'),
              cell: (c) => (
                <div>
                  <Link href={`/app/case/?id=${c.id}`} className="font-medium hover:text-bronze">
                    {c.title}
                  </Link>
                  <p className="text-xs text-ink-soft">{data.clientName.get(c.clientId)}</p>
                </div>
              ),
            },
            { header: t('cases.category'), cell: (c) => t(`cat.${c.category}`, undefined, c.category) },
            { header: t('cases.court'), cell: (c) => data.courtName.get(c.courtId) },
            { header: t('cases.next'), cell: (c) => <span className="whitespace-nowrap">{c.nextHearing ? formatDate(c.nextHearing) : '—'}</span> },
            {
              header: t('cases.status'),
              cell: (c) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={c.status} />
                  <LockBadge item={c} />
                </div>
              ),
            },
            ...(canEdit
              ? [
                  {
                    header: t('edit.actions', undefined, 'Actions'),
                    cell: (c: Case) => (
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-ink-soft transition hover:bg-line/50 hover:text-ink"
                        aria-label={t('edit.case.editAria', { title: c.title }, `Edit case ${c.title}`)}
                        title={t('edit.edit', undefined, 'Edit')}
                        onClick={() => setEditing(c)}
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}
      {data && view === 'table' && data.rows.length > most && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm text-ink-soft">
          <span>{t('cases.showing', { n: most, total: data.rows.length })}</span>
          <button type="button" className={btn.ghost} onClick={() => setMost(most + ROWS)}>
            {t('cases.showMore')}
          </button>
        </div>
      )}
      {editing && data && (
        <CaseFormModal
          initial={editing}
          courts={data.courts}
          clients={data.clients}
          members={data.members}
          onClose={() => setEditing(null)}
          onSaved={(c, reopened) => {
            setEditing(null);
            toast.show(t(reopened ? 'edit.case.reopened' : 'edit.case.saved', { title: c.title }, `Saved changes to “${c.title}”`));
          }}
        />
      )}
      {adding && data && (
        <CaseFormModal
          courts={data.courts}
          clients={data.clients}
          onClose={() => setAdding(false)}
          onSaved={(c) => {
            setAdding(false);
            toast.show(t('cases.saved', { title: c.title }));
            setTimeout(() => router.push(`/app/case/?id=${c.id}`), 700);
          }}
        />
      )}
      {toast.node}
    </>
  );
}

export default function CasesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CasesInner />
    </Suspense>
  );
}
