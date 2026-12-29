'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, CalendarDays, Pencil, Plus, Trash2, UserRound, Users, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useRole } from '../../../components/shell/RoleProvider';
import { btn, Card, CardTitle, EmptyState, inputCls } from '../../../components/ui';
import { errorText } from '../../../components/ui/errorText';
import { Loading } from '../../../components/ui/Loading';
import { LockBadge, ShareSwitch, useSharing } from '../../../components/ui/Privacy';
import { useToast } from '../../../components/ui/Toast';
import { ConfirmDialog, type Confirm } from '../../../components/ui/ConfirmDialog';
import { caseLabel } from '../../../lib/caseLabel';
import { addDays, formatDate } from '../../../lib/dates';
import { attempt, Field, FormModal } from '../../../components/ui/Modal';
import { useLang } from '../../../lib/i18n';
import { addTask, deleteTask, setTaskDone, updateTask } from '../../../lib/mutations';
import { isPrivateItem, privateCaseIds } from '../../../lib/privateSplit';
import { listMembers } from '../../../lib/repo';
import { getDb } from '../../../lib/store';
import { useData } from '../../../lib/useData';
import { useToday } from '../../../lib/useToday';
import type { Case, Court, Member, Task } from '../../../types';

type View = 'person' | 'due';

function CheckBox({ done, onToggle, label }: { done: boolean; onToggle: () => void; label: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      onClick={onToggle}
      whileTap={reduce ? undefined : { scale: 0.8 }}
      animate={done && !reduce ? { scale: [1, 1.25, 1] } : { scale: 1 }}
      transition={{ duration: 0.35 }}
      className="group/tick -m-3 -mt-2.5 grid h-11 w-11 shrink-0 place-items-center rounded-lg"
    >
      <span className={`grid h-5 w-5 place-items-center rounded-md border-2 transition-colors ${done ? 'border-ok bg-ok' : 'border-line bg-paper group-hover/tick:border-bronze'}`}>
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden>
          <motion.path
            d="M3 8.5 6.5 12 13 4.5"
            fill="none"
            stroke="white"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }}
            transition={{ duration: reduce ? 0 : 0.3, ease: 'easeOut' }}
          />
        </svg>
      </span>
    </motion.button>
  );
}

function TaskItem({ t, today, cases, members, showAssignee, onMsg, onEdit, onDelete }: { t: Task; today: string; cases: Case[]; members: Member[]; showAssignee: boolean; onMsg: (m: string) => void; onEdit: (t: Task) => void; onDelete: (t: Task) => void }) {
  const reduce = useReducedMotion();
  const { t: tr } = useLang();
  const overdue = !t.done && !!t.due && t.due < today;
  const dueToday = !t.done && t.due === today;
  const c = cases.find((x) => x.id === t.caseId);
  const who = members.find((m) => m.id === t.assigneeId);
  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? undefined : { opacity: 0, x: 24 }}
      transition={{ duration: 0.3 }}
      className={`group flex gap-3 rounded-xl border p-3 ${overdue ? 'border-danger/40 bg-danger/[0.05]' : 'border-line bg-paper'}`}
    >
      <CheckBox
        done={t.done}
        label={tr(t.done ? 'tasks.reopen' : 'tasks.complete', { title: t.title })}
        onToggle={() => {
          setTaskDone(t.id, !t.done);
          if (!t.done) onMsg(tr('tasks.completed'));
        }}
      />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium ${t.done ? 'text-ink-soft line-through' : ''}`}>{t.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
          <LockBadge item={t} db={{ cases }} />
          {t.due && (
            <span className={`inline-flex items-center gap-1 ${overdue ? 'font-semibold text-danger' : dueToday ? 'font-semibold text-bronze' : ''}`}>
              {overdue ? <AlertTriangle className="h-3 w-3" aria-hidden /> : <CalendarDays className="h-3 w-3" aria-hidden />}
              {overdue ? tr('tasks.overdueOn', { date: formatDate(t.due) }) : dueToday ? tr('tasks.dueToday') : formatDate(t.due)}
            </span>
          )}
          {showAssignee && who && (
            <span className="inline-flex items-center gap-1">
              <UserRound className="h-3 w-3" aria-hidden /> {who.name}
            </span>
          )}
          {c && (
            <Link href={`/app/case/?id=${c.id}`} className="max-w-full truncate hover:text-bronze">
              {c.title}
            </Link>
          )}
        </div>
      </div>
      <div className="-my-2.5 -me-2.5 flex shrink-0">
        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-md text-ink-soft opacity-60 transition hover:bg-line/60 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
          aria-label={tr('edit.task.editAria', { title: t.title }, `Edit task: ${t.title}`)}
          title={tr('edit.edit', undefined, 'Edit')}
          onClick={() => onEdit(t)}
        >
          <Pencil className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-md text-ink-soft opacity-60 transition hover:bg-danger/10 hover:text-danger group-hover:opacity-100"
          aria-label={tr('tasks.deleteAria', { title: t.title })}
          onClick={() => onDelete(t)}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </motion.li>
  );
}

/** Who is doing what, by when: one tab of the Deadlines & Tasks page. */
export function TasksView() {
  const { t: tr } = useLang();
  const { member, plan } = useRole();
  // A solo advocate is the only person: tasks are grouped by due date, with nobody else to assign to.
  const solo = plan === 'solo';
  const toast = useToast();
  const [picked, setView] = useState<View>('person');
  const view: View = solo ? 'due' : picked;
  const [mine, setMine] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const sharing = useSharing().available;
  const today = useToday();
  const [form, setForm] = useState({ title: '', assigneeId: '', caseId: '', due: '' });
  const [shared, setShared] = useState(true);
  const [err, setErr] = useState('');
  const data = useData(async () => {
    const db = getDb();
    return { tasks: db.tasks, cases: db.cases, courts: db.courts, members: await listMembers() };
  });

  if (!data) return <Loading label={tr('tasks.loading')} />;
  const { cases, courts, members } = data;
  const tasks = data.tasks.filter((t) => !mine || t.assigneeId === member.id);
  const order = (a: Task, b: Task) => Number(a.done) - Number(b.done) || (a.due ?? '9999').localeCompare(b.due ?? '9999');
  const lockedByCase = !!form.caseId && privateCaseIds({ cases }).has(form.caseId);
  const overdueCount = tasks.filter((t) => !t.done && t.due && t.due < today).length;

  const isMember = (id: string) => members.some((m) => m.id === id);
  // Brought from the device before sign-up, or held by someone who has left the chamber.
  const unassigned = tasks.filter((t) => !isMember(t.assigneeId)).sort(order);

  const columns: { id: string; title: string; hint?: string; tone?: string; rows: Task[] }[] =
    view === 'person'
      ? [
          ...(unassigned.length ? [{ id: 'nobody', title: tr('tasks.notAssigned'), tone: 'text-bronze', rows: unassigned }] : []),
          ...members
            .filter((m) => !mine || m.id === member.id)
            .map((m) => ({ id: m.id, title: m.name, hint: tr(`role.${m.role}`, undefined, m.role[0].toUpperCase() + m.role.slice(1)), rows: tasks.filter((t) => t.assigneeId === m.id).sort(order) })),
        ]
      : (() => {
          const week = addDays(today, 7);
          const open = tasks.filter((t) => !t.done);
          return [
            { id: 'over', title: tr('tasks.col.over'), tone: 'text-danger', rows: open.filter((t) => t.due && t.due < today) },
            { id: 'today', title: tr('tasks.col.today'), tone: 'text-bronze', rows: open.filter((t) => t.due === today) },
            { id: 'week', title: tr('tasks.col.week'), rows: open.filter((t) => t.due && t.due > today && t.due <= week) },
            { id: 'later', title: tr('tasks.col.later'), rows: open.filter((t) => !t.due || t.due > week) },
            { id: 'done', title: tr('tasks.col.done'), tone: 'text-ok', rows: tasks.filter((t) => t.done) },
          ].map((c) => ({ ...c, rows: [...c.rows].sort(order) }));
        })();

  const askDelete = (t: Task) =>
    setConfirm({
      title: tr('tasks.deleteAsk'),
      body: (
        <>
          <p className="font-medium text-ink">{t.title}</p>
          <p>{tr(sharing && !isPrivateItem(t, { cases }) ? 'tasks.deleteAll' : 'tasks.deleteOwn')}</p>
        </>
      ),
      confirm: tr('edit.delete'),
      danger: true,
      run: () => {
        deleteTask(t.id);
        toast.show(tr('tasks.deleted'));
      },
    });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      addTask({ title: form.title, assigneeId: form.assigneeId || member.id || members[0]?.id, caseId: form.caseId || undefined, due: form.due || undefined, private: !lockedByCase && !shared });
      setForm({ title: '', assigneeId: form.assigneeId, caseId: '', due: '' });
      setShared(true);
      setErr('');
      toast.show(tr('tasks.added'));
    } catch (x) {
      setErr(errorText(x, tr));
    }
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button className={btn.primary} onClick={() => setAdding((v) => !v)}>
          {adding ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} {adding ? tr('tasks.close') : tr('tasks.add')}
        </button>
        {!solo && (
          <div className="flex gap-1 rounded-xl border border-line bg-paper p-1 text-sm" role="tablist" aria-label={tr('tasks.group')}>
            {(
              [
                ['person', tr('tasks.byPerson'), Users],
                ['due', tr('tasks.byDue'), CalendarDays],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                role="tab"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${view === id ? 'bg-night text-ivory' : 'hover:bg-line/50'}`}
              >
                <Icon className="h-4 w-4" aria-hidden /> {label}
              </button>
            ))}
          </div>
        )}
        {!solo && (
          <button
            aria-pressed={mine}
            onClick={() => setMine((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${mine ? 'border-bronze bg-bronze/15 text-bronze' : 'border-line bg-paper hover:border-bronze/40'}`}
          >
            <UserRound className="h-4 w-4" aria-hidden /> {tr('tasks.mine')}
          </button>
        )}
        {overdueCount > 0 && (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-danger">
            <AlertTriangle className="h-4 w-4" aria-hidden /> {tr('tasks.overdueN', { n: overdueCount })}
          </span>
        )}
      </div>

      {adding && (
        <Card className="mb-6">
          <CardTitle>{tr('tasks.new')}</CardTitle>
          <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-ink-soft sm:col-span-2 lg:col-span-4">
              {tr('tasks.what')}
              <input className={`${inputCls} mt-1`} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={tr('tasks.whatEg')} required />
            </label>
            {!solo && (
              <label className="text-xs text-ink-soft">
                {tr('tasks.assign')}
                <select className={`${inputCls} mt-1`} value={form.assigneeId || member.id} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={`text-xs text-ink-soft ${solo ? 'sm:col-span-1 lg:col-span-3' : 'lg:col-span-2'}`}>
              {tr('tasks.case')}
              <select className={`${inputCls} mt-1`} value={form.caseId} onChange={(e) => setForm({ ...form, caseId: e.target.value })}>
                <option value="">{tr('tasks.noCase')}</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {caseLabel(c, courts)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-ink-soft">
              {tr('tasks.due')}
              <input type="date" className={`${inputCls} mt-1`} value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
            </label>
            <ShareSwitch shared={shared} onChange={setShared} lockedByCase={lockedByCase} className="sm:col-span-2 lg:col-span-4" />
            {err && <p className="text-sm text-danger sm:col-span-2 lg:col-span-4">{err}</p>}
            <div className="sm:col-span-2 lg:col-span-4">
              <button type="submit" className={btn.primary}>
                <Plus className="h-4 w-4" aria-hidden /> {tr('tasks.add')}
              </button>
            </div>
          </form>
        </Card>
      )}

      {tasks.length === 0 && !adding ? (
        <EmptyState
          title={tr('tasks.none')}
          body={tr(solo ? 'tasks.noneSolo' : 'tasks.noneTeam')}
        />
      ) : (
        <div className={`grid grid-cols-1 gap-4 ${view === 'person' ? 'md:grid-cols-2 xl:grid-cols-3' : 'md:grid-cols-2 xl:grid-cols-5'}`}>
          {columns.map((col) => (
            <section key={col.id} className="rounded-2xl border border-line bg-cream/40 p-3">
              <header className="mb-3 flex items-baseline justify-between px-1">
                <h2 className={`font-semibold ${col.tone ?? ''}`}>{col.title}</h2>
                <span className="text-xs text-ink-soft">
                  {col.hint ? `${col.hint} · ` : ''}
                  {tr('tasks.open', { n: col.rows.filter((t) => !t.done).length })}
                </span>
              </header>
              <ul className="space-y-2">
                <AnimatePresence initial={false}>
                  {col.rows.map((t) => (
                    <TaskItem key={t.id} t={t} today={today} cases={cases} members={members} showAssignee={view === 'due'} onMsg={toast.show} onEdit={setEditing} onDelete={askDelete} />
                  ))}
                </AnimatePresence>
              </ul>
              {col.rows.length === 0 && <p className="px-1 py-4 text-center text-xs text-ink-soft">{tr('tasks.empty')}</p>}
            </section>
          ))}
        </div>
      )}
      {editing && (
        <TaskEditModal
          task={editing}
          cases={cases}
          courts={courts}
          members={members}
          solo={solo}
          me={member.id}
          onClose={() => setEditing(null)}
          onDone={(m) => {
            setEditing(null);
            toast.show(m);
          }}
        />
      )}
      <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} />
      {toast.node}
    </>
  );
}

/** Change a task's wording, assignee, case or due date. */
function TaskEditModal({ task, cases, courts, members, solo, me, onClose, onDone }: { task: Task; cases: Case[]; courts: Court[]; members: Member[]; solo: boolean; me: string; onClose: () => void; onDone: (m: string) => void }) {
  const { t } = useLang();
  /** Who has it now; '' when that is nobody in the chamber. On a solo practice it then becomes the lawyer's own. */
  const holder = members.some((m) => m.id === task.assigneeId) ? task.assigneeId : '';
  const [form, setForm] = useState({ title: task.title, assigneeId: holder || (solo ? me : ''), caseId: cases.find((c) => c.id === task.caseId)?.id ?? '', due: task.due ?? '' });
  const [shared, setShared] = useState(() => !isPrivateItem(task, { cases }));
  const { available } = useSharing();
  const lockedByCase = !!form.caseId && privateCaseIds({ cases }).has(form.caseId);
  const [err, setErr] = useState('');
  return (
    <FormModal
      title={t('edit.task.title', undefined, 'Edit task')}
      onClose={onClose}
      error={err}
      onSubmit={() => attempt(() => updateTask(task.id, { ...form, assigneeId: form.assigneeId || undefined, ...(available && !lockedByCase ? { private: !shared } : {}) }), setErr, () => onDone(t('edit.task.saved', undefined, 'Task updated')))}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('edit.task.what', undefined, 'What needs doing')} className="sm:col-span-2">
          <input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        {!solo && (
          <Field label={t('edit.task.assignee', undefined, 'Assign to')}>
            <select className={inputCls} value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
              {!holder && <option value="">{t('tasks.notAssigned')}</option>}
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t('edit.task.due', undefined, 'Due')}>
          <input type="date" className={inputCls} value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
        </Field>
        <Field label={t('edit.task.case', undefined, 'Case (optional)')} className="sm:col-span-2">
          <select className={inputCls} value={form.caseId} onChange={(e) => setForm({ ...form, caseId: e.target.value })}>
            <option value="">{t('edit.task.noCase', undefined, 'No case')}</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {caseLabel(c, courts)}
              </option>
            ))}
          </select>
        </Field>
        <ShareSwitch shared={shared} onChange={setShared} lockedByCase={lockedByCase} className="sm:col-span-2" />
      </div>
    </FormModal>
  );
}
