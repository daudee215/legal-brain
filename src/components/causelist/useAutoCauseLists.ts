'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { analyse, complete, download, droppedKey, findingKey, relevantCourts, type Analysis, type Downloaded, type Dropped, type Finding } from '../../lib/autoCauseList';
import { saveCauseListHits } from '../../lib/causeList';
import { todayKey } from '../../lib/dates';
import { can } from '../../lib/permissions';
import { listCases, listCauseList, listCourts } from '../../lib/repo';
import { useData } from '../../lib/useData';
import type { Case, Court } from '../../types';
import { useRole } from '../shell/RoleProvider';

const LAST_SYNC = 'lb.causelists.lastSync';
const DISMISSED = 'lb.causelists.dismissed';

/**
 * One download shared by everything in this tab (the app layout checks quietly while a page checks too). All of them
 * must read the same lists: with a copy each, an older and a newer one would keep overwriting each other's entries.
 */
let shared: { key: string; at: number; data: Downloaded } | null = null;
let inflight: { key: string } | null = null;
const watchers = new Set<() => void>();
function watch(fn: () => void) {
  watchers.add(fn);
  return () => {
    watchers.delete(fn);
  };
}
/** Which entries the shared download has replaced, so nothing can make one list replace the same one over and over. */
let savedFrom: { data: Downloaded | null; keys: Set<string> } = { data: null, keys: new Set() };

/** Check the lists, unless a complete check for the same day and courts is younger than `maxAgeMs`. */
function ensure(key: string, courts: string[], maxAgeMs: number, force = false): void {
  if (!force && shared && shared.key === key && complete(shared.data) && Date.now() - shared.at < maxAgeMs) return;
  if (inflight?.key === key) return;
  const mine = { key };
  inflight = mine;
  void download(courts, todayKey(), fetch, shared?.data ?? null).then((data) => {
    if (inflight !== mine) return; // a check for another day or other courts has started since
    inflight = null;
    shared = { key, at: Date.now(), data };
    if (complete(data)) {
      try {
        window.localStorage.setItem(LAST_SYNC, String(Date.now()));
      } catch {
        /* ignore */
      }
    }
    watchers.forEach((fn) => fn());
  });
}

function readDismissed(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DISMISSED);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

/** Milliseconds since the last complete automatic check on this device (Infinity if never). */
export function sinceLastSync(): number {
  try {
    const at = Number(window.localStorage.getItem(LAST_SYNC));
    return at ? Date.now() - at : Infinity;
  } catch {
    return Infinity;
  }
}

export interface AutoCauseLists {
  ready: boolean;
  analysis: Analysis | null;
  download: Downloaded | null;
  cases: Case[];
  courts: Court[];
  /** Courts the chamber has live cases in. */
  relevant: string[];
  canEdit: boolean;
  /** Save a finding as confirmed: entry for its day + next date moved to that day. */
  accept: (f: Finding) => void;
  dismiss: (f: Finding) => void;
  /** Hide the notice that a case is no longer on its list (it was checked with the court). */
  dismissDropped: (d: Dropped) => void;
  refresh: () => void;
}

/**
 * Downloads the published cause lists for the courts the chamber practises in (at most once per `maxAgeMs`),
 * matches them on this device, and saves same-day matches automatically for members who may edit cases.
 */
export function useAutoCauseLists({ enabled = true, maxAgeMs = 10 * 60 * 1000 }: { enabled?: boolean; maxAgeMs?: number } = {}): AutoCauseLists {
  const { role } = useRole();
  const canEdit = can(role, 'cases.edit');
  const data = useData(async () => ({ cases: await listCases({}), causeList: await listCauseList(), courts: await listCourts() }));
  const latest = useSyncExternalStore(watch, () => shared, () => null);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());

  useEffect(() => setDismissed(readDismissed()), []);

  const relevant = useMemo(() => (data ? relevantCourts(data.cases) : []), [data]);
  const key = `${todayKey()}|${[...relevant].sort().join(',')}`;
  const dl = enabled && latest?.key === key ? latest.data : null;

  useEffect(() => {
    if (!enabled || !data) return;
    const check = () => ensure(key, relevant, maxAgeMs);
    check();
    // A failed check is never kept as fresh, so this repeats it as soon as the signal returns.
    window.addEventListener('online', check);
    return () => window.removeEventListener('online', check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, maxAgeMs, !!data]);

  const analysis = useMemo(
    () => (dl && data ? analyse(dl.files, data.cases, data.causeList, todayKey(), dismissed) : null),
    [dl, data, dismissed],
  );

  // Same-day matches: add court room and serial number without asking (the date itself does not change).
  useEffect(() => {
    if (!analysis || !canEdit) return;
    if (savedFrom.data !== dl) savedFrom = { data: dl, keys: new Set() };
    for (const g of analysis.toSave) {
      const hits = g.hits.filter((h) => {
        const was = data?.causeList.find((e) => e.caseId === h.caseId && e.date === g.date);
        const k = `${g.date}|${h.caseId}|${was ? `${was.courtRoom}|${was.srNo}|${was.bench}` : ''}`;
        return !savedFrom.keys.has(k) && !!savedFrom.keys.add(k);
      });
      if (hits.length) saveCauseListHits(g.date, hits, 'place');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis, canEdit]);

  const hide = useCallback((key: string) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(key);
      try {
        window.localStorage.setItem(DISMISSED, JSON.stringify([...next].slice(-300)));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const accept = useCallback(
    (f: Finding) => {
      if (!canEdit) return;
      saveCauseListHits(f.date, [{ ...f.hit, kind: 'matched' }]);
    },
    [canEdit],
  );

  return {
    ready: !!analysis || (!!data && !enabled),
    analysis,
    download: dl,
    cases: data?.cases ?? [],
    courts: data?.courts ?? [],
    relevant,
    canEdit,
    accept,
    dismiss: (f) => hide(findingKey(f)),
    dismissDropped: (d) => hide(droppedKey(d)),
    refresh: () => ensure(key, relevant, maxAgeMs, true),
  };
}
