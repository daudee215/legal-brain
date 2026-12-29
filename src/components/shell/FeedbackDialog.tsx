'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { friendlyError } from '../../lib/cloud/client';
import { errorText } from '../ui/errorText';
import { FEEDBACK_KINDS, myFeedback, pageOf, submitFeedback, type FeedbackKind, type MyFeedback } from '../../lib/cloud/feedback';
import { formatDate } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { inputCls } from '../ui';
import { Field, FormModal } from '../ui/Modal';
import { useCloud } from './CloudProvider';

/** "Report a problem / suggest": a short note to the operator, with the page it came from and any replies. */
export function FeedbackDialog({ open, onClose, onSent }: { open: boolean; onClose: () => void; onSent: () => void }) {
  const { t } = useLang();
  const { sync } = useCloud();
  const [kind, setKind] = useState<FeedbackKind>('problem');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [earlier, setEarlier] = useState<MyFeedback[]>([]);

  useEffect(() => {
    if (!open) return;
    setErr('');
    void myFeedback().then(setEarlier);
  }, [open]);

  if (!open) return null;

  const send = async () => {
    if (busy) return;
    if (text.trim().length < 3) return setErr(t('fb.short'));
    setBusy(true);
    try {
      await submitFeedback(kind, text, pageOf(window.location.href), sync.chamberId);
      setText('');
      onClose();
      onSent();
    } catch (e) {
      setErr(errorText(friendlyError(e), t));
    } finally {
      setBusy(false);
    }
  };

  // In the page body: opened from the top bar, whose blur would otherwise make "fixed" mean "inside the bar".
  return createPortal(
    <FormModal title={t('fb.title')} onClose={onClose} onSubmit={() => void send()} error={err} submitLabel={t('fb.send')}>
      <fieldset className="mb-3">
        <legend className="mb-1 text-sm font-medium">{t('fb.kind')}</legend>
        <div className="flex flex-wrap gap-2">
          {FEEDBACK_KINDS.map((k) => (
            <label
              key={k}
              className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${kind === k ? 'border-bronze bg-bronze/10 text-ink' : 'border-line text-ink-soft'}`}
            >
              <input type="radio" name="fb-kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {t(`fb.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t('fb.message')}>
        <textarea rows={5} maxLength={2000} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('fb.placeholder')} />
      </Field>
      <p className="mt-2 text-xs text-ink-soft">{t('fb.private')}</p>
      {earlier.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium">
            {t('fb.earlier')} ({earlier.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {earlier.map((f) => (
              <li key={f.id} className="rounded-lg border border-line p-2">
                <p className="text-xs text-ink-soft">
                  {formatDate(f.at)} · {t(`fb.${f.kind}`)} · {t(`fb.status.${f.status}`)}
                </p>
                <p className="whitespace-pre-wrap">{f.message}</p>
                {f.reply && (
                  <p className="mt-1 whitespace-pre-wrap rounded bg-bronze/10 p-2">
                    <span className="font-medium">{t('fb.reply')}:</span> {f.reply}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </FormModal>,
    document.body,
  );
}
