'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(min-width: 768px)'; // Tailwind's md

const watch = (changed: () => void) => {
  const m = window.matchMedia?.(QUERY);
  m?.addEventListener?.('change', changed);
  return () => m?.removeEventListener?.('change', changed);
};

/** Whether the screen is at least as wide as Tailwind's `md`, or null where that cannot be asked (the static HTML). */
export function useWide(): boolean | null {
  return useSyncExternalStore(
    watch,
    () => window.matchMedia?.(QUERY)?.matches ?? null,
    () => null,
  );
}
