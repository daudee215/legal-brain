'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useLang } from '../../lib/i18n';
import { useDialogFocus } from '../outcome/useDialogFocus';
import { btn } from './index';

export interface Confirm {
  title: string;
  body: React.ReactNode;
  confirm: string;
  danger?: boolean;
  run: () => void;
}

export function ConfirmDialog({ c, onClose }: { c: Confirm | null; onClose: () => void }) {
  return <AnimatePresence>{c && <Question c={c} onClose={onClose} />}</AnimatePresence>;
}

function Question({ c, onClose }: { c: Confirm; onClose: () => void }) {
  const { t } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  /** A quick second tap lands while the box is still fading away: it must not do the thing twice. */
  const ran = useRef(false);
  useDialogFocus(box, onClose);
  // After the hook, which has to see where the focus was before.
  useEffect(() => cancel.current?.focus(), []);
  return (
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-night/50 p-4 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        ref={box}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-md rounded-2xl border border-line bg-paper p-6 shadow-2xl outline-none"
        initial={{ y: 20, scale: 0.97 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 20, scale: 0.97 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-title" className="font-serif text-xl font-semibold">
          {c.title}
        </h2>
        <div className="mt-2 space-y-2 text-sm text-ink-soft">{c.body}</div>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancel} className={btn.ghost} onClick={onClose}>
            {t('edit.cancel', undefined, 'Cancel')}
          </button>
          <button
            className={c.danger ? `${btn.primary} bg-danger hover:bg-danger/90` : btn.bronze}
            onClick={() => {
              if (ran.current) return;
              ran.current = true;
              c.run();
              onClose();
            }}
          >
            {c.confirm}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
