'use client';

import { useState } from 'react';
import { useLang } from '../../lib/i18n';
import { ConfirmDialog, type Confirm } from '../ui/ConfirmDialog';

/** Says that the typing is kept on this device (or came back, or could not be kept), with a button to clear it. */
export function KeptNote({ text, saved, onClear }: { text: string; saved: boolean; onClear: () => void }) {
  const { t } = useLang();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  return (
    <div className={`rounded-lg px-3 py-2 text-xs ${saved ? 'bg-bronze/10 text-ink-soft' : 'bg-danger/10 text-danger'}`}>
      <p>{saved ? text : t('draft.notKept')}</p>
      <button
        type="button"
        className="mt-1 min-h-6 font-medium text-ink underline underline-offset-2 hover:text-bronze"
        onClick={() => setConfirm({ title: t('draft.clearQ'), body: <p>{t('draft.clearBody')}</p>, confirm: t('draft.clear'), danger: true, run: onClear })}
      >
        {t('draft.clear')}
      </button>
      <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
