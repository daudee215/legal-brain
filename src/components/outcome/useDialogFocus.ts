'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Dialogs open now, the newest last: only that one answers the keyboard. */
const open: HTMLElement[] = [];

/**
 * Keyboard behaviour of a dialog. Focus moves into it when it opens (to `box`, which needs tabIndex={-1}, unless a
 * field inside already has it), Tab stays inside, Escape closes it, and focus goes back to where it was at the end.
 */
export function useDialogFocus(box: RefObject<HTMLElement | null>, onClose: () => void) {
  // Read before a field with autoFocus takes the focus.
  const [back] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    open.push(el);
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (open.at(-1) !== el) return;
      const now = document.activeElement;
      // The keys belong to a dialog without this hook that is open over this one (the app lock).
      const other = now?.closest('[role=dialog], [role=alertdialog]');
      if (other && !el.contains(other) && !other.contains(el)) return;
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab') return;
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const outside = !el.contains(now) || now === el;
      const to = e.shiftKey ? (outside || now === all[0] ? all.at(-1) : undefined) : !el.contains(now) || now === all.at(-1) ? all[0] : undefined;
      if (!to) return;
      e.preventDefault();
      to.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(el), 1);
      // Not when another dialog, or the person, has moved the focus somewhere else meanwhile.
      const now = document.activeElement;
      const lost = !now || now === document.body || el.contains(now);
      if (lost && back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    };
  }, [box, back]);
}

/** The same for a dialog drawn by a component that stays when it is closed: put this inside the dialog. */
export function DialogFocus({ box, onClose }: { box: RefObject<HTMLElement | null>; onClose: () => void }) {
  useDialogFocus(box, onClose);
  return null;
}

/** Ref for a message that replaces a form: focus goes to it, so a screen reader reads it and Tab carries on from there. */
export const focusWhenShown = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
