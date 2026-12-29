'use client';

import { CheckCircle2, CircleDashed, Pencil, Plus, Receipt, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatDate, todayKey } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { moneyError, pkr } from '../../lib/money';
import { addExpense, deleteExpense, EXPENSE_KINDS, setExpenseReimbursed, updateExpense } from '../../lib/mutations';
import { attempt, Field, FormModal, iconBtnCls } from '../ui/Modal';
import { getDb } from '../../lib/store';
import { useData } from '../../lib/useData';
import type { Expense } from '../../types';
import { btn, Card, CardTitle, EmptyState, inputCls } from '../ui';
import { useToast } from '../ui/Toast';

const KINDS = EXPENSE_KINDS;

/** Out-of-pocket costs on one case, and how much the client still owes back. */
export function ExpensesPanel({ caseId }: { caseId: string }) {
  const toast = useToast();
  const { t } = useLang();
  const kindName = (k: Expense['kind']) => t(`money.kind.${k}`, undefined, k);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [form, setForm] = useState({ kind: KINDS[0], amount: '', date: '', note: '' });
  const [err, setErr] = useState('');
  const rows = useData(async () => getDb().expenses.filter((e) => e.caseId === caseId).sort((a, b) => (a.date < b.date ? 1 : -1)), [caseId]);

  const owed = rows?.filter((e) => !e.reimbursed).reduce((a, e) => a + e.amount, 0) ?? 0;
  const spent = rows?.reduce((a, e) => a + e.amount, 0) ?? 0;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      addExpense({ caseId, kind: form.kind, amount: Number(form.amount), date: form.date || todayKey(), note: form.note.trim() || undefined });
      setForm({ kind: form.kind, amount: '', date: '', note: '' });
      setErr('');
      setAdding(false);
      toast.show(t('money.exp.added'));
    } catch (x) {
      setErr(moneyError(t, (x as Error).message));
    }
  };

  return (
    <Card>
      <CardTitle
        action={
          <button className={btn.ghost} onClick={() => setAdding((v) => !v)}>
            <Plus className="h-4 w-4" aria-hidden /> {adding ? t('edit.close') : t('money.exp.add')}
          </button>
        }
      >
        {t('money.exp.title')}
      </CardTitle>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-line bg-cream/50 p-3">
          <p className="text-xs uppercase tracking-wide text-ink-soft">{t('money.exp.owed')}</p>
          <p className={`font-serif text-2xl font-bold ${owed ? 'text-danger' : 'text-ok'}`}>{pkr(owed)}</p>
        </div>
        <div className="rounded-xl border border-line bg-cream/50 p-3">
          <p className="text-xs uppercase tracking-wide text-ink-soft">{t('money.exp.spent')}</p>
          <p className="font-serif text-2xl font-bold">{pkr(spent)}</p>
        </div>
      </div>

      {adding && (
        <form onSubmit={submit} className="mb-4 grid gap-3 rounded-xl border border-line bg-cream/40 p-4 sm:grid-cols-2">
          <label className="text-xs text-ink-soft">
            {t('edit.expense.kind')}
            <select className={`${inputCls} mt-1`} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Expense['kind'] })}>
              {KINDS.map((k) => (
                <option key={k} value={k}>{kindName(k)}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-ink-soft">
            {t('edit.expense.amount')}
            <input type="number" min="1" inputMode="numeric" className={`${inputCls} mt-1`} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
          </label>
          <label className="text-xs text-ink-soft">
            {t('edit.expense.date')}
            <input type="date" className={`${inputCls} mt-1`} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </label>
          <label className="text-xs text-ink-soft">
            {t('edit.expense.note')}
            <input className={`${inputCls} mt-1`} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder={t('money.exp.optional')} />
          </label>
          {err && <p className="text-sm text-danger sm:col-span-2">{err}</p>}
          <div className="sm:col-span-2">
            <button type="submit" className={btn.primary}>
              {t('money.exp.save')}
            </button>
          </div>
        </form>
      )}

      {rows && rows.length === 0 ? (
        <EmptyState title={t('money.exp.none')} body={t('money.exp.noneBody')} />
      ) : (
        <ul className="divide-y divide-line">
          {rows?.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2.5 text-sm">
              <Receipt className="h-4 w-4 shrink-0 text-bronze" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {kindName(e.kind)} <span className="font-normal text-ink-soft">· {formatDate(e.date)}</span>
                </p>
                {e.note && <p className="truncate text-xs text-ink-soft">{e.note}</p>}
              </div>
              <span className="font-semibold tabular-nums">{pkr(e.amount)}</span>
              <button
                type="button"
                className={iconBtnCls}
                aria-label={t('edit.expense.editAria', { kind: kindName(e.kind), date: formatDate(e.date) }, `Edit expense ${e.kind} of ${formatDate(e.date)}`)}
                title={t('edit.edit', undefined, 'Edit')}
                onClick={() => setEditing(e)}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden />
              </button>
              <button
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${e.reimbursed ? 'bg-ok/15 text-ok' : 'bg-line/70 text-ink hover:bg-bronze/15'}`}
                aria-pressed={e.reimbursed}
                title={e.reimbursed ? t('money.exp.markUnpaid') : t('money.exp.markPaid')}
                onClick={() => setExpenseReimbursed(e.id, !e.reimbursed)}
              >
                {e.reimbursed ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <CircleDashed className="h-3.5 w-3.5" aria-hidden />}
                {e.reimbursed ? t('money.exp.paid') : t('money.exp.unpaid')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <ExpenseEditModal
          expense={editing}
          onClose={() => setEditing(null)}
          onDone={(m) => {
            setEditing(null);
            toast.show(m);
          }}
        />
      )}
      {toast.node}
    </Card>
  );
}

/** Correct an expense (kind, amount, date, note) or delete it. */
function ExpenseEditModal({ expense, onClose, onDone }: { expense: Expense; onClose: () => void; onDone: (m: string) => void }) {
  const { t } = useLang();
  const [form, setForm] = useState({ kind: expense.kind, amount: String(expense.amount), date: expense.date.slice(0, 10), note: expense.note ?? '' });
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState('');
  return (
    <FormModal
      title={t('edit.expense.title', undefined, 'Edit expense')}
      onClose={onClose}
      error={err}
      onSubmit={() =>
        attempt(
          () => updateExpense(expense.id, { kind: form.kind, amount: Number(form.amount), date: form.date, note: form.note }),
          (m) => setErr(moneyError(t, m)),
          () => onDone(t('edit.expense.saved', undefined, 'Expense updated')),
        )
      }
      extra={
        confirming ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t('edit.expense.confirmDelete', undefined, 'Delete this expense?')}</span>
            <button
              type="button"
              className={`${btn.primary} bg-danger hover:bg-danger/90`}
              onClick={() => attempt(() => deleteExpense(expense.id), setErr, () => onDone(t('edit.expense.deleted', undefined, 'Expense deleted')))}
            >
              {t('edit.delete', undefined, 'Delete')}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setConfirming(false)}>
              {t('edit.keep', undefined, 'Keep')}
            </button>
          </span>
        ) : (
          <button type="button" className={`${btn.ghost} text-danger`} onClick={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" aria-hidden /> {t('edit.expense.delete', undefined, 'Delete expense')}
          </button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('edit.expense.kind', undefined, 'Kind')}>
          <select className={inputCls} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Expense['kind'] })}>
            {KINDS.map((k) => (
              <option key={k} value={k}>{t(`money.kind.${k}`, undefined, k)}</option>
            ))}
          </select>
        </Field>
        <Field label={t('edit.expense.amount', undefined, 'Amount (Rs)')}>
          <input type="number" min="1" inputMode="numeric" className={inputCls} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        </Field>
        <Field label={t('edit.expense.date', undefined, 'Date')}>
          <input type="date" className={inputCls} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </Field>
        <Field label={t('edit.expense.note', undefined, 'Note')}>
          <input className={inputCls} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
      </div>
    </FormModal>
  );
}

export default ExpensesPanel;
