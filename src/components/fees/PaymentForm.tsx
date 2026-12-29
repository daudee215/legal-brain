'use client';

import { motion } from 'framer-motion';
import { useState } from 'react';
import { isRealDate, LAST_DAY, todayKey } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { moneyError, pkr } from '../../lib/money';
import { addPayment, upsertFee } from '../../lib/mutations';
import type { FeePayment } from '../../types';
import { btn, inputCls } from '../ui';

const MODES: FeePayment['mode'][] = ['Cash', 'Cheque', 'Bank transfer', 'Online'];

/** Set the agreed fee and/or record a payment received from the client. `promiseId`: the promise it is paid against, if any. */
export function PaymentForm({ caseId, agreed, initialAmount, initialNote, promiseId, onDone }: { caseId: string; agreed?: number; initialAmount?: number; initialNote?: string; promiseId?: string; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const [fee, setFee] = useState(agreed ? String(agreed) : '');
  const [amount, setAmount] = useState(initialAmount ? String(initialAmount) : '');
  const [mode, setMode] = useState<FeePayment['mode']>('Cash');
  const [date, setDate] = useState(todayKey());
  const [note, setNote] = useState(initialNote ?? '');
  const [err, setErr] = useState('');

  return (
    <motion.form
      id="payment-form"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      className="mb-5 overflow-hidden rounded-xl border border-bronze/30 bg-bronze/5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErr('');
        try {
          const f = Number(fee.replace(/,/g, ''));
          const a = Number(amount.replace(/,/g, ''));
          // Before the fee is saved: a payment refused after it would leave half the form saved.
          if (amount && !(a > 0)) throw new Error('Amount must be more than zero');
          if (amount && !isRealDate(date)) throw new Error('Payment date is required');
          if (fee && f !== agreed) upsertFee(caseId, f);
          if (amount) addPayment(caseId, { date, amount: a, mode, note: note.trim() || undefined }, promiseId);
          if (!amount && !(fee && f !== agreed)) throw new Error(t('money.need'));
          onDone(amount ? t('money.recorded', { amount: pkr(a) }) : t('edit.fee.saved'));
        } catch (x) {
          setErr(moneyError(t, (x as Error).message));
        }
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-sm">
          <span className="mb-1 block font-medium">{t('edit.fee.agreed')}</span>
          <input className={inputCls} inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder={t('money.eg', { n: 150000 })} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">{t('edit.payment.amount')}</span>
          <input className={inputCls} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={t('money.eg', { n: 25000 })} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">{t('edit.payment.mode')}</span>
          <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value as FeePayment['mode'])}>
            {MODES.map((m) => (
              <option key={m} value={m}>{t(`munshi.mode.${m}`, undefined, m)}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">{t('edit.payment.date')}</span>
          <input type="date" className={inputCls} max={LAST_DAY} required={!!amount} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium">{t('edit.payment.note')}</span>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('money.notePh')} />
        </label>
      </div>
      {err && <p className="mt-2 text-sm text-danger">{err}</p>}
      <div className="mt-3 flex justify-end">
        <button type="submit" className={btn.primary}>
          {t('money.save')}
        </button>
      </div>
    </motion.form>
  );
}
