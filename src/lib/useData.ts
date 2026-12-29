'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { reportError } from './errorReport';
import { subscribe } from './store';
import { useToday } from './useToday';

/** What is on screen now, could not be read, and so has nothing to show. */
const failed = new Set<object>();
const watchers = new Set<() => void>();
function mark(who: object, bad: boolean) {
  if (failed.has(who) === bad) return;
  if (bad) failed.add(who);
  else failed.delete(who);
  watchers.forEach((fn) => fn());
}
function watch(fn: () => void) {
  watchers.add(fn);
  return () => {
    watchers.delete(fn);
  };
}
/** Something on this page could not be read, so what is still waiting for it should say so and not wait for ever. */
export function useLoadFailed(): boolean {
  return useSyncExternalStore(watch, () => failed.size > 0, () => false);
}

/**
 * Loads data on the client after mount, and reloads whenever the practice data changes
 * (an edit on this page, another page, or another tab) and when a new day begins while the page is open.
 * The site is a static export, so anything date-relative ("today") must be computed in the browser, not at build time.
 * When the loader fails the operator is told, and what was on screen stays; with nothing to show yet, see useLoadFailed.
 */
export function useData<T>(loader: () => Promise<T>, deps: unknown[] = []): T | null {
  const [data, setData] = useState<T | null>(null);
  const [version, setVersion] = useState(0);
  const today = useToday();
  const [self] = useState(() => ({}));
  useEffect(() => subscribe(() => setVersion((v) => v + 1)), []);
  useEffect(() => () => mark(self, false), [self]);
  useEffect(() => {
    let alive = true;
    loader().then(
      (d) => {
        if (!alive) return;
        setData(d);
        mark(self, false);
      },
      (e: unknown) => {
        console.error(e);
        void reportError(e);
        if (alive && data === null) mark(self, true);
      },
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version, today]);
  return data;
}
