'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { pktDateKey } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { moneyError } from '../../lib/money';
import { deletePayment, PAYMENT_MODES, updatePayment, upsertFee } from '../../lib/mutations';
import type { FeePayment } from '../../types';
import { btn, inputCls } from '../ui';
import { attempt, Field, FormModal } from '../ui/Modal';

const num = (s: string) => Number(s.replace(/,/g, '').trim());

/** Change the professional fee agreed with the client for one case. */
export function AgreedFeeModal({ caseId, agreed, onClose, onDone }: { caseId: string; agreed?: number; onClose: () => void; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const [fee, setFee] = useState(agreed !== undefined ? String(agreed) : '');
  const [err, setErr] = useState('');
  return (
    <FormModal
      title={t('edit.fee.title', undefined, 'Edit agreed fee')}
      onClose={onClose}
      error={err}
      onSubmit={() =>
        attempt(
          () => {
            if (!fee.trim()) throw new Error(t('edit.fee.need', undefined, 'Enter the agreed fee'));
            upsertFee(caseId, num(fee));
          },
          (m) => setErr(moneyError(t, m)),
          () => onDone(t('edit.fee.saved', undefined, 'Agreed fee saved')),
        )
      }
    >
      <Field label={t('edit.fee.agreed', undefined, 'Agreed fee (Rs)')}>
        <input className={inputCls} inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder={t('money.eg', { n: 150000 })} />
      </Field>
    </FormModal>
  );
}

/** Correct a recorded payment, or delete one recorded by mistake. `index` is its place in the ledger when the form was opened. */
export function PaymentEditModal({ caseId, index, payment, onClose, onDone }: { caseId: string; index: number; payment: FeePayment; onClose: () => void; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const [amount, setAmount] = useState(String(payment.amount));
  const [mode, setMode] = useState<FeePayment['mode']>(payment.mode);
  const [date, setDate] = useState(pktDateKey(payment.date));
  const [note, setNote] = useState(payment.note ?? '');
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState('');

  return (
    <FormModal
      title={t('edit.payment.title', undefined, 'Edit payment')}
      onClose={onClose}
      error={err}
      onSubmit={() =>
        attempt(
          () => updatePayment(caseId, index, { amount: num(amount), mode, date, note }, payment.id),
          (m) => setErr(moneyError(t, m)),
          () => onDone(t('edit.payment.saved', undefined, 'Payment updated')),
        )
      }
      extra={
        confirming ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t('edit.payment.confirmDelete', undefined, 'Delete this payment?')}</span>
            <button
              type="button"
              className={`${btn.primary} bg-danger hover:bg-danger/90`}
              onClick={() => attempt(() => deletePayment(caseId, index, payment.id), setErr, () => onDone(t('edit.payment.deleted', undefined, 'Payment deleted')))}
            >
              {t('edit.delete', undefined, 'Delete')}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setConfirming(false)}>
              {t('edit.keep', undefined, 'Keep')}
            </button>
          </span>
        ) : (
          <button type="button" className={`${btn.ghost} text-danger`} onClick={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" aria-hidden /> {t('edit.payment.delete', undefined, 'Delete payment')}
          </button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('edit.payment.amount', undefined, 'Amount received (Rs)')}>
          <input className={inputCls} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label={t('edit.payment.mode', undefined, 'Mode')}>
          <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value as FeePayment['mode'])}>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>{t(`munshi.mode.${m}`, undefined, m)}</option>
            ))}
          </select>
        </Field>
        <Field label={t('edit.payment.date', undefined, 'Date')}>
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t('edit.payment.note', undefined, 'Note')}>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('money.notePh')} />
        </Field>
      </div>
      <p className="mt-3 text-xs text-ink-soft">{t('edit.payment.hint', undefined, 'Each payment keeps its receipt number. A deleted number is not used again.')}</p>
    </FormModal>
  );
}
