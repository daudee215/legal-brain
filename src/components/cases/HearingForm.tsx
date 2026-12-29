'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatDate, isRealDate, LAST_DAY, pktDateKey, pktHhmm, pktIso, todayKey } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { deleteHearing, updateHearing } from '../../lib/mutations';
import type { Hearing } from '../../types';
import { btn, inputCls } from '../ui';
import { attempt, Field, FormModal } from '../ui/Modal';

/** Keep the time of day of the original entry when only the date is corrected. */
function withDay(orig: string | undefined, key: string): string {
  if (!orig) return pktIso(key);
  if (/^\d{4}-\d{2}-\d{2}$/.test(orig)) return key;
  return pktIso(key, pktHhmm(orig));
}

/**
 * Correct a hearing already recorded in a case's history, or delete it when it was recorded by mistake.
 * `index` is the hearing's place in `case.hearings` when the form was opened. Recording new outcomes stays in OutcomeDialog.
 */
export function HearingEditModal({ caseId, index, hearing, onClose, onDone }: { caseId: string; index: number; hearing: Hearing; onClose: () => void; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const [date, setDate] = useState(pktDateKey(hearing.date));
  const [proceedings, setProceedings] = useState(hearing.proceedings);
  const [next, setNext] = useState(hearing.nextDate ? pktDateKey(hearing.nextDate) : '');
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState('');

  const save = () =>
    attempt(
      () => {
        if (!date) throw new Error(t('edit.hearing.needDate', undefined, 'Hearing date is required'));
        if (!isRealDate(date) || (date > todayKey() && date !== pktDateKey(hearing.date))) throw new Error(t('out.err.hearing'));
        if (next && !isRealDate(next)) throw new Error(t('edit.case.badNext'));
        if (next && next < date) throw new Error(t('edit.hearing.nextBefore'));
        updateHearing(
          caseId,
          index,
          {
            date: withDay(hearing.date, date),
            proceedings,
            nextDate: next ? withDay(hearing.nextDate ?? hearing.date, next) : '',
          },
          hearing.id,
        );
      },
      setErr,
      () => onDone(t('edit.hearing.saved', undefined, 'Hearing corrected')),
    );

  const remove = () => {
    let next: string | undefined;
    attempt(
      () => {
        next = deleteHearing(caseId, index, hearing.id).nextHearing;
      },
      setErr,
      () => onDone(next ? t('edit.hearing.deletedNext', { date: formatDate(next) }) : t('edit.hearing.deleted', undefined, 'Hearing deleted')),
    );
  };

  return (
    <FormModal
      title={t('edit.hearing.title', undefined, 'Correct hearing')}
      onClose={onClose}
      onSubmit={save}
      error={err}
      extra={
        confirming ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              {t('edit.hearing.confirmDelete', undefined, 'Delete this hearing from the history?')}
              <span className="block text-xs text-ink-soft">{t(hearing.undo ? 'edit.hearing.goesBack' : 'edit.hearing.staysPut')}</span>
            </span>
            <button
              type="button"
              className={`${btn.primary} bg-danger hover:bg-danger/90`}
              onClick={remove}
            >
              {t('edit.delete', undefined, 'Delete')}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setConfirming(false)}>
              {t('edit.keep', undefined, 'Keep')}
            </button>
          </span>
        ) : (
          <button type="button" className={`${btn.ghost} text-danger`} onClick={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" aria-hidden /> {t('edit.hearing.delete', undefined, 'Delete hearing')}
          </button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('edit.hearing.date', undefined, 'Hearing date')}>
          <input type="date" className={inputCls} max={LAST_DAY} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t('edit.hearing.next', undefined, 'Next date')}>
          <input type="date" className={inputCls} max={LAST_DAY} value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label={t('edit.hearing.proceedings', undefined, 'Proceedings')} className="sm:col-span-2">
          <textarea rows={4} className={inputCls} value={proceedings} onChange={(e) => setProceedings(e.target.value)} />
        </Field>
      </div>
      <p className="mt-3 text-xs text-ink-soft">{t('edit.hearing.hint', undefined, "If the case's next date came from this hearing, it moves with the corrected next date.")}</p>
    </FormModal>
  );
}
