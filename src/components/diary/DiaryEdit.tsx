'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { caseLabel } from '../../lib/caseLabel';
import { LAST_DAY, pktDateKey } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { deleteDiary, updateDiary } from '../../lib/mutations';
import { isPrivateItem, privateCaseIds } from '../../lib/privateSplit';
import type { Case, Court, DiaryEntry } from '../../types';
import { btn, inputCls } from '../ui';
import { attempt, Field, FormModal } from '../ui/Modal';
import { ShareSwitch, useSharing } from '../ui/Privacy';

/** Correct a diary note's text, day or linked case, or delete it. */
export function DiaryEditModal({ entry, cases, courts = [], onClose, onDone }: { entry: DiaryEntry; cases: Case[]; courts?: Court[]; onClose: () => void; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const [text, setText] = useState(entry.text);
  const [date, setDate] = useState(() => pktDateKey(entry.date));
  // A case that was deleted is left out, so saving drops the link to it.
  const [caseId, setCaseId] = useState(cases.find((c) => c.id === entry.caseId)?.id ?? '');
  const [shared, setShared] = useState(() => !isPrivateItem(entry, { cases }));
  const { available } = useSharing();
  const lockedByCase = !!caseId && privateCaseIds({ cases }).has(caseId);
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState('');
  return (
    <FormModal
      title={t('edit.diary.title', undefined, 'Edit note')}
      onClose={onClose}
      error={err}
      onSubmit={() => attempt(() => updateDiary(entry.id, { text, date, caseId, ...(available && !lockedByCase ? { private: !shared } : {}) }), setErr, () => onDone(t('edit.diary.saved', undefined, 'Note updated')))}
      extra={
        confirming ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t('edit.diary.confirmDelete', undefined, 'Delete this note?')}</span>
            <button
              type="button"
              className={`${btn.primary} bg-danger hover:bg-danger/90`}
              onClick={() => attempt(() => deleteDiary(entry.id), setErr, () => onDone(t('edit.diary.deleted', undefined, 'Note deleted')))}
            >
              {t('edit.delete', undefined, 'Delete')}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setConfirming(false)}>
              {t('edit.keep', undefined, 'Keep')}
            </button>
          </span>
        ) : (
          <button type="button" className={`${btn.ghost} text-danger`} onClick={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" aria-hidden /> {t('edit.diary.delete', undefined, 'Delete note')}
          </button>
        )
      }
    >
      <div className="space-y-3">
        <Field label={t('edit.diary.text', undefined, 'Note')}>
          <textarea rows={4} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Field label={t('edit.diary.date', undefined, 'Date')}>
          <input type="date" required className={inputCls} max={LAST_DAY} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t('edit.diary.case', undefined, 'Linked case')}>
          <select className={inputCls} value={caseId} onChange={(e) => setCaseId(e.target.value)}>
            <option value="">{t('edit.diary.noCase', undefined, 'Not linked to a case')}</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {caseLabel(c, courts)}
              </option>
            ))}
          </select>
        </Field>
        <ShareSwitch shared={shared} onChange={setShared} lockedByCase={lockedByCase} />
      </div>
    </FormModal>
  );
}
