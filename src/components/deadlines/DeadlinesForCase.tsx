'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { AlarmClock, AlertOctagon, CalendarCheck, CheckCircle2, Hourglass, Pencil, Plus, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatDate, todayKey } from '../../lib/dates';
import { addDeadline, computeDeadline, deleteDeadline, markFiled, sortByUrgency, updateDeadline, type DeadlineInfo, type DeadlineStatus } from '../../lib/deadlines';
import { REMEDIES, startsOutsideOrder } from '../../lib/limitation';
import { RemedyBasis, RemedyOptions, RemedyWarning, RunsFrom, usePeriodLabel, useRemedyName } from './RemedyOptions';
import { useLang, type LangCtx } from '../../lib/i18n';
import { can } from '../../lib/permissions';
import { getDb } from '../../lib/store';
import { useData } from '../../lib/useData';
import type { Case, Deadline } from '../../types';
import { useRole } from '../shell/RoleProvider';
import { btn, Card, CardTitle, EmptyState, inputCls } from '../ui';
import { errorText } from '../ui/errorText';
import { Field, FormModal } from '../ui/Modal';
import { useToast } from '../ui/Toast';

export const VERIFY_NOTE = 'Check limitation periods against the Limitation Act 1908 and the relevant rules before relying on them.';

type T = LangCtx['t'];

/** `label` is the key of the status name. */
const LOOK: Record<DeadlineStatus, { icon: LucideIcon; label: string; ring: string; text: string; chip: string }> = {
  overdue: { icon: AlertOctagon, label: 'dl.overdue', ring: 'border-danger/50 bg-danger/[0.06]', text: 'text-danger', chip: 'bg-danger text-ivory dark:text-paper' },
  urgent: { icon: AlarmClock, label: 'dl.urgent', ring: 'border-danger/40 bg-danger/[0.04]', text: 'text-danger', chip: 'bg-danger/15 text-danger' },
  soon: { icon: Hourglass, label: 'dl.soon', ring: 'border-bronze/40 bg-bronze/[0.05]', text: 'text-bronze', chip: 'bg-bronze/15 text-bronze' },
  ok: { icon: CalendarCheck, label: 'lim.onTrack', ring: 'border-line bg-paper', text: 'text-ok', chip: 'bg-ok/15 text-ok' },
  filed: { icon: CheckCircle2, label: 'dl.filed', ring: 'border-ok/30 bg-ok/[0.04]', text: 'text-ok', chip: 'bg-ok/15 text-ok' },
};

function countdownText(info: DeadlineInfo, d: Deadline, t: T) {
  if (info.status === 'filed') return { big: '✓', small: d.filedOn ? t('lim.filedOn', { date: formatDate(d.filedOn) }) : t('dl.filed') };
  if (info.daysLeft < 0) return { big: String(-info.daysLeft), small: t(info.daysLeft === -1 ? 'lim.dayOver' : 'lim.daysOver') };
  if (info.daysLeft === 0) return { big: '0', small: t('lim.lastToday') };
  return { big: String(info.daysLeft), small: t(info.daysLeft === 1 ? 'lim.dayLeft' : 'lim.daysLeft') };
}

export function DeadlineCard({
  d,
  info,
  caseTitle,
  showCase = true,
  onMsg,
  canEdit = false,
  cases = [],
}: {
  d: Deadline;
  info: DeadlineInfo;
  caseTitle?: string;
  showCase?: boolean;
  onMsg: (m: string) => void;
  /** Show "Edit" (the full form). Only roles that may edit cases can change limitation countdowns. */
  canEdit?: boolean;
  cases?: Case[];
}) {
  const { t } = useLang();
  const remedyName = useRemedyName();
  const period = usePeriodLabel();
  const look = LOOK[info.status];
  const Icon = look.icon;
  const cd = countdownText(info, d, t);
  const [fullEdit, setFullEdit] = useState(false);
  const [editing, setEditing] = useState(false);
  // What was typed in the "Copy dates" panel. Null shows the saved date, which Edit or a colleague may change while the card is open.
  const [applied, setApplied] = useState<string | null>(null);
  const [ready, setReady] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const reduce = useReducedMotion();
  const { remedy } = info;

  /** Open the panel with the saved dates, not those typed and then cancelled. */
  const toggleCopyDates = () => {
    setApplied(null);
    setReady(null);
    setErr('');
    setEditing((v) => !v);
  };

  const save = () => {
    try {
      updateDeadline(d.id, { copyAppliedOn: (applied ?? d.copyAppliedOn) || undefined, copyReadyOn: (ready ?? d.copyReadyOn) || undefined });
      setEditing(false);
      setErr('');
      onMsg(t('lim.copySaved'));
    } catch (e) {
      setErr(errorText(e, t));
    }
  };

  return (
    <motion.article
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-2xl border p-5 transition-shadow hover:shadow-lg hover:shadow-bronze/5 ${look.ring}`}
    >
      <div className="flex items-start gap-4">
        <div className={`flex min-w-[5.5rem] flex-col items-center rounded-xl border border-line bg-paper px-3 py-2 ${look.text}`}>
          <span className="font-serif text-4xl font-bold leading-none tabular-nums">{cd.big}</span>
          <span className="mt-1 text-center text-[11px] font-medium leading-tight">{cd.small}</span>
        </div>
        <div className="min-w-0 flex-1">
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${look.chip}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden /> {t(look.label)}
          </span>
          <h3 className="mt-1.5 font-semibold leading-snug">{remedyName(remedy)}</h3>
          {showCase && caseTitle && (
            <Link href={`/app/case/?id=${d.caseId}`} className="block truncate text-sm text-ink-soft hover:text-bronze">
              {caseTitle}
            </Link>
          )}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-ink-soft sm:grid-cols-3">
            <div>
              <dt>{t('lim.starts')}</dt>
              <dd className="font-medium text-ink">{formatDate(d.orderDate)}</dd>
            </div>
            <div>
              <dt>{t('lim.lastDay')}</dt>
              <dd className={`font-semibold ${look.text}`}>{formatDate(info.lastDay)}</dd>
            </div>
            <div>
              <dt>{t('lim.copyTime')}</dt>
              <dd className="font-medium text-ink">{!remedy.copies ? t('lim.copyNotCounted') : info.excludedDays ? t('lim.copyDays', { n: info.excludedDays }) : t('lim.copyNone')}</dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] text-ink-soft">
            {period(remedy)} · <span dir="ltr" lang="en">{info.basis}</span>
            {d.note ? ` · ${d.note}` : ''}
          </p>
          <p className="mt-1 text-[11px] text-ink-soft">
            <RunsFrom r={remedy} />
            {/* Older countdowns were asked for the order date, whatever the period runs from. */}
            {!d.filedOn && startsOutsideOrder(remedy) && <strong className="block font-medium text-ink">{t('lim.checkStart', { date: formatDate(d.orderDate) })}</strong>}
          </p>
          {!d.filedOn && <RemedyWarning r={remedy} className="mt-2" />}
        </div>
      </div>

      {editing && remedy.copies && (
        <div className="mt-4 grid gap-3 rounded-xl border border-line bg-cream/50 p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="text-xs text-ink-soft">
            {t('edit.deadline.applied')}
            <input type="date" className={`${inputCls} mt-1`} value={applied ?? d.copyAppliedOn ?? ''} onChange={(e) => setApplied(e.target.value)} />
          </label>
          <label className="text-xs text-ink-soft">
            {t('edit.deadline.ready')}
            <input type="date" className={`${inputCls} mt-1`} value={ready ?? d.copyReadyOn ?? ''} onChange={(e) => setReady(e.target.value)} />
          </label>
          <div className="flex gap-2">
            <button className={btn.primary} onClick={save}>
              {t('lim.save')}
            </button>
            <button className={btn.ghost} onClick={() => setEditing(false)}>
              {t('edit.cancel')}
            </button>
          </div>
          {err && <p className="text-xs text-danger sm:col-span-3">{err}</p>}
        </div>
      )}

      {canEdit && (
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line/70 pt-3">
        {d.filedOn ? (
          <button
            className={btn.ghost}
            onClick={() => {
              markFiled(d.id, null);
              onMsg(t('lim.undone'));
            }}
          >
            <Undo2 className="h-4 w-4" aria-hidden /> {t('lim.undoFiled')}
          </button>
        ) : (
          <>
            <button
              className={btn.bronze}
              onClick={() => {
                markFiled(d.id, todayKey());
                onMsg(t('lim.markedFiled'));
              }}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden /> {t('lim.markFiled')}
            </button>
            {remedy.copies && (
              <button className={btn.ghost} onClick={toggleCopyDates}>
                <Pencil className="h-4 w-4" aria-hidden /> {t('lim.copyDates')}
              </button>
            )}
          </>
        )}
        {(
          <button
            type="button"
            className={btn.ghost}
            aria-label={t('edit.deadline.editAria', { remedy: remedyName(remedy) }, `Edit countdown ${remedy.label}`)}
            onClick={() => setFullEdit(true)}
          >
            <Pencil className="h-4 w-4" aria-hidden /> {t('edit.edit', undefined, 'Edit')}
          </button>
        )}
        <button
          className={`${btn.ghost} ml-auto text-danger`}
          aria-label={t('lim.delete')}
          onClick={() => {
            if (window.confirm(t('lim.deleteAsk'))) {
              deleteDeadline(d.id);
              onMsg(t('lim.deleted'));
            }
          }}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>
      )}
      {fullEdit && (
        <DeadlineEditModal
          d={d}
          cases={cases}
          onClose={() => setFullEdit(false)}
          onDone={(m) => {
            setFullEdit(false);
            onMsg(m);
          }}
        />
      )}
    </motion.article>
  );
}

/** Change every part of a countdown: case, remedy, start date, copy dates, filing date and note. */
function DeadlineEditModal({ d, cases, onClose, onDone }: { d: Deadline; cases: Case[]; onClose: () => void; onDone: (m: string) => void }) {
  const { t } = useLang();
  const [form, setForm] = useState({
    caseId: d.caseId,
    remedyId: d.remedyId,
    orderDate: d.orderDate.slice(0, 10),
    copyAppliedOn: d.copyAppliedOn?.slice(0, 10) ?? '',
    copyReadyOn: d.copyReadyOn?.slice(0, 10) ?? '',
    filedOn: d.filedOn?.slice(0, 10) ?? '',
    note: d.note ?? '',
  });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const remedy = REMEDIES.find((r) => r.id === form.remedyId)!;
  const save = () => {
    if (!form.caseId) return setErr(t('lim.err.case'));
    try {
      updateDeadline(d.id, {
        caseId: form.caseId,
        remedyId: form.remedyId,
        orderDate: form.orderDate,
        // Not shown for a remedy without copy time, so the saved dates stay as they are (and count again if the remedy is changed back).
        copyAppliedOn: (remedy.copies ? form.copyAppliedOn : d.copyAppliedOn) || undefined,
        copyReadyOn: (remedy.copies ? form.copyReadyOn : d.copyReadyOn) || undefined,
        filedOn: form.filedOn || undefined,
        note: form.note.trim() || undefined,
      });
    } catch (e) {
      return setErr(errorText(e, t));
    }
    onDone(t('edit.deadline.saved', undefined, 'Countdown updated'));
  };
  return (
    <FormModal title={t('edit.deadline.title', undefined, 'Edit countdown')} onClose={onClose} error={err} onSubmit={save}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {cases.length > 0 && (
          <Field label={t('edit.deadline.case', undefined, 'Case')} className="sm:col-span-2">
            <select className={inputCls} value={form.caseId} onChange={set('caseId')}>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} {c.caseNo ? `(${c.caseNo})` : ''}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t('edit.deadline.remedy', undefined, 'Remedy')} className="sm:col-span-2">
          <select className={inputCls} value={form.remedyId} onChange={set('remedyId')}>
            <RemedyOptions />
          </select>
        </Field>
        <div className="-mt-2 space-y-2 sm:col-span-2">
          <RemedyBasis r={remedy} />
          <RemedyWarning r={remedy} />
        </div>
        <Field label={t('lim.start')}>
          <input type="date" className={inputCls} value={form.orderDate} onChange={set('orderDate')} />
        </Field>
        <Field label={t('edit.deadline.note', undefined, 'Note (optional)')}>
          <input className={inputCls} value={form.note} onChange={set('note')} />
        </Field>
        {remedy.copies && (
          <>
            <Field label={t('edit.deadline.applied', undefined, 'Certified copy applied on')}>
              <input type="date" className={inputCls} value={form.copyAppliedOn} onChange={set('copyAppliedOn')} />
            </Field>
            <Field label={t('edit.deadline.ready', undefined, 'Certified copy ready on')}>
              <input type="date" className={inputCls} value={form.copyReadyOn} onChange={set('copyReadyOn')} />
            </Field>
          </>
        )}
        <Field label={t('edit.deadline.filed', undefined, 'Filed on')}>
          <input type="date" className={inputCls} value={form.filedOn} onChange={set('filedOn')} />
        </Field>
      </div>
    </FormModal>
  );
}

/** Form to start a limitation countdown. Pass `caseId` to fix the case (case page). */
export function DeadlineForm({ cases, caseId, onDone }: { cases: Case[]; caseId?: string; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const [form, setForm] = useState({ caseId: caseId ?? '', remedyId: REMEDIES[0].id, orderDate: '', copyAppliedOn: '', copyReadyOn: '', note: '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const remedy = REMEDIES.find((r) => r.id === form.remedyId)!;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const copies = remedy.copies ? {} : { copyAppliedOn: '', copyReadyOn: '' }; // typed for another remedy, then hidden
      addDeadline({ ...form, ...copies, caseId: caseId ?? form.caseId });
      setForm((f) => ({ ...f, orderDate: '', copyAppliedOn: '', copyReadyOn: '', note: '' }));
      setErr('');
      onDone(t('lim.started'));
    } catch (x) {
      setErr(errorText(x, t));
    }
  };

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {!caseId && (
        <label className="text-xs text-ink-soft sm:col-span-2">
          {t('edit.deadline.case')}
          <select className={`${inputCls} mt-1`} value={form.caseId} onChange={set('caseId')} required>
            <option value="">{t('lim.pickCase')}</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} {c.caseNo ? `(${c.caseNo})` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="text-xs text-ink-soft sm:col-span-2">
        {t('edit.deadline.remedy')}
        <select className={`${inputCls} mt-1`} value={form.remedyId} onChange={set('remedyId')}>
          <RemedyOptions />
        </select>
      </label>
      <div className="-mt-2 space-y-2 sm:col-span-2">
        <RemedyBasis r={remedy} />
        <RemedyWarning r={remedy} />
      </div>
      <label className="text-xs text-ink-soft">
        {t('lim.start')}
        <input type="date" className={`${inputCls} mt-1`} value={form.orderDate} onChange={set('orderDate')} required />
      </label>
      <label className="text-xs text-ink-soft">
        {t('edit.deadline.note')}
        <input className={`${inputCls} mt-1`} value={form.note} onChange={set('note')} placeholder={t('lim.notePh')} />
      </label>
      {remedy.copies && (
        <>
          <label className="text-xs text-ink-soft">
            {t('edit.deadline.applied')}
            <input type="date" className={`${inputCls} mt-1`} value={form.copyAppliedOn} onChange={set('copyAppliedOn')} />
          </label>
          <label className="text-xs text-ink-soft">
            {t('edit.deadline.ready')}
            <input type="date" className={`${inputCls} mt-1`} value={form.copyReadyOn} onChange={set('copyReadyOn')} />
          </label>
        </>
      )}
      {err && <p className="text-sm text-danger sm:col-span-2">{err}</p>}
      <div className="sm:col-span-2">
        <button type="submit" className={btn.primary}>
          <Plus className="h-4 w-4" aria-hidden /> {t('lim.startOne')}
        </button>
      </div>
    </form>
  );
}

/** Limitation countdowns for one case — drop into the case page. */
export function DeadlinesForCase({ caseId }: { caseId: string }) {
  const { t } = useLang();
  const toast = useToast();
  const canEdit = can(useRole().role, 'cases.edit');
  const [adding, setAdding] = useState(false);
  const data = useData(async () => {
    const today = todayKey();
    const db = getDb();
    const rows = db.deadlines
      .filter((d) => d.caseId === caseId && REMEDIES.some((r) => r.id === d.remedyId))
      .map((d) => ({ d, info: computeDeadline(d, today) }));
    return { rows: sortByUrgency(rows), cases: db.cases };
  }, [caseId]);

  return (
    <Card>
      <CardTitle
        action={
          canEdit ? (
            <button className={btn.ghost} onClick={() => setAdding((v) => !v)}>
              <Plus className="h-4 w-4" aria-hidden /> {adding ? t('lim.close') : t('lim.startOne')}
            </button>
          ) : undefined
        }
      >
        {t('lim.cards')}
      </CardTitle>
      {adding && data && (
        <div className="mb-4 rounded-xl border border-line bg-cream/40 p-4">
          <DeadlineForm
            cases={data.cases}
            caseId={caseId}
            onDone={(m) => {
              setAdding(false);
              toast.show(m);
            }}
          />
        </div>
      )}
      {data && data.rows.length === 0 && !adding && <EmptyState title={t('lim.empty')} body={t('lim.emptyBody')} />}
      <div className="space-y-3">
        {data?.rows.map(({ d, info }) => (
          <DeadlineCard key={d.id} d={d} info={info} showCase={false} onMsg={toast.show} canEdit={canEdit} cases={data?.cases} />
        ))}
      </div>
      <p className="mt-3 text-[11px] text-ink-soft">{t('dl.verifyNote', undefined, VERIFY_NOTE)}</p>
      {toast.node}
    </Card>
  );
}

export default DeadlinesForCase;
