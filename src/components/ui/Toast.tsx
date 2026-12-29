'use client';

import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLang } from '../../lib/i18n';

/** A short message at the bottom of the screen: `show` for what was done, `fail` for what was not (it stays longer, and can be closed). */
export function useToast() {
  const { t } = useLang();
  const [msg, setMsg] = useState<{ text: string; failed: boolean } | null>(null);
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), msg.failed ? 8000 : 2800);
    return () => clearTimeout(id);
  }, [msg]);
  const show = useCallback((text: string) => setMsg({ text, failed: false }), []);
  const fail = useCallback((text: string) => setMsg({ text, failed: true }), []);
  const box = 'fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-xl px-4 py-3 text-sm shadow-xl';
  // In the page body, so a bar or card that blurs or moves what is inside it cannot carry the message with it.
  const node = msg
    ? createPortal(
        msg.failed ? (
          <div role="alert" className={`${box} w-max max-w-[92vw] border border-danger/40 bg-paper text-danger`}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> <span className="min-w-0">{msg.text}</span>
            <button type="button" className="-my-2 -me-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-danger/10" aria-label={t('safety.dismiss')} onClick={() => setMsg(null)}>
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ) : (
          <div role="status" className={`${box} bg-night text-ivory`}>
            <CheckCircle2 className="h-4 w-4 text-bronze-soft" /> {msg.text}
          </div>
        ),
        document.body,
      )
    : null;
  return { show, fail, node };
}
