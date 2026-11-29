'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLang } from '../../lib/i18n';
import { deleteDiary, updateDiary } from '../../lib/mutations';
import { isPrivateItem, privateCaseIds } from '../../lib/privateSplit';
import type { Case, DiaryEntry } from '../../types';
import { btn, inputCls } from '../ui';
import { attempt, Field, FormModal } from '../ui/Modal';
import { ShareSwitch, useSharing } from '../ui/Privacy';

/** Correct a diary note's text or linked case, or delete it. */
export function DiaryEditModal({ entry, cases, onClose, onDone }: { entry: DiaryEntry; cases: Case[]; onClose: () => void; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const [text, setText] = useState(entry.text);
  const [caseId, setCaseId] = useState(entry.caseId ?? '');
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
      onSubmit={() => attempt(() => updateDiary(entry.id, { text, caseId, ...(available && !lockedByCase ? { private: !shared } : {}) }), setErr, () => onDone(t('edit.diary.saved', undefined, 'Note updated')))}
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
        <Field label={t('edit.diary.case', undefined, 'Linked case')}>
          <select className={inputCls} value={caseId} onChange={(e) => setCaseId(e.target.value)}>
            <option value="">{t('edit.diary.noCase', undefined, 'Not linked to a case')}</option>
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </Field>
        <ShareSwitch shared={shared} onChange={setShared} lockedByCase={lockedByCase} />
      </div>
    </FormModal>
  );
}
