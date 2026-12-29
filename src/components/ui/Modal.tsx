'use client';

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLang } from '../../lib/i18n';
import { useDialogFocus } from '../outcome/useDialogFocus';
import { errorText } from './errorText';
import { btn } from './index';

/**
 * A centred dialog holding one form — the same look as "Add a case". Focus goes to the first field on
 * open, Tab stays inside, Escape closes, and Enter in a field submits. Used for every "Edit …" form in the app.
 * Once something was typed or picked, a press outside no longer closes it (easily done by accident on a phone), and Escape
 * asks first. The close button and Cancel always close.
 */
export function FormModal({
  title,
  onClose,
  onSubmit,
  error,
  submitLabel,
  children,
  extra,
  wide,
  label,
}: {
  title: string;
  /** Accessible name of the dialog when it should differ from the visible title. */
  label?: string;
  onClose: () => void;
  onSubmit: () => void;
  error?: string;
  submitLabel?: string;
  children: React.ReactNode;
  /** Shown at the start of the button row (e.g. a Delete button). */
  extra?: React.ReactNode;
  wide?: boolean;
}) {
  const { t } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const changed = useRef(false);

  useDialogFocus(box, () => {
    if (!changed.current || window.confirm(t('safety.discard'))) onClose();
  });
  // After the hook, which has to see where the focus was before.
  useEffect(() => {
    const first = form.current?.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])');
    first?.focus();
  }, []);

  return (
    <div
      ref={box}
      tabIndex={-1}
      className="fixed inset-0 z-50 grid place-items-center bg-night/50 p-4 outline-none"
      role="dialog"
      aria-modal="true"
      aria-label={label ?? title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !changed.current) onClose();
      }}
    >
      <form
        ref={form}
        noValidate
        onChange={() => {
          changed.current = true;
        }}
        className={`max-h-[90dvh] w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} overflow-y-auto rounded-2xl bg-paper p-6 text-ink shadow-2xl`}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('edit.close', undefined, 'Close')} className="rounded p-1 hover:bg-line">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        {children}
        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {errorText(error, t)}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {extra && <div className="me-auto">{extra}</div>}
          <button type="button" onClick={onClose} className={btn.ghost}>
            {t('edit.cancel', undefined, 'Cancel')}
          </button>
          <button type="submit" className={btn.primary}>
            {submitLabel ?? t('edit.save', undefined, 'Save changes')}
          </button>
        </div>
      </form>
    </div>
  );
}

/** One labelled field in a FormModal. */
export function Field({ label, className = '', children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`text-sm ${className}`}>
      <span className="mb-1 block font-medium">{label}</span>
      {children}
    </label>
  );
}

/** Small pencil-style icon button with a full accessible name, e.g. "Edit client Ali Raza". */
export const iconBtnCls = 'rounded-lg p-1.5 text-ink-soft transition hover:bg-line/50 hover:text-ink';

/** Run a mutation; on success close and toast, on failure show its message in the form (FormModal puts it in the screen language). */
export function attempt(run: () => void, setErr: (m: string) => void, onOk: () => void) {
  try {
    run();
    setErr('');
    onOk();
  } catch (e) {
    setErr(e instanceof Error ? e.message : String(e));
  }
}
