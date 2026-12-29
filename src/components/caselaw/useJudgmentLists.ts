'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COURT_LISTS, listOfId, loadCourtList, newestFirst, type CourtList, type OfficialJudgment } from '../../lib/caselaw';

/**
 * The library's lists, each shown as it arrives, so one slow or failed court never holds back the others. They come
 * two at a time, the chosen court ahead of the rest: together they are about 5 MB.
 */
export function useCourtLists(chosen: CourtList | null) {
  const [lists, setLists] = useState<Partial<Record<CourtList, OfficialJudgment[]>>>({});
  const [failed, setFailed] = useState<CourtList[]>([]);
  const started = useRef(new Map<CourtList, Promise<void>>());
  const first = useRef<CourtList | null>(null);

  const load = useCallback((list: CourtList) => {
    let p = started.current.get(list);
    if (!p) {
      p = loadCourtList(list).then(
        (rows) => setLists((prev) => ({ ...prev, [list]: rows })),
        () => setFailed((prev) => [...prev, list]),
      );
      started.current.set(list, p);
    }
    return p;
  }, []);

  useEffect(() => {
    first.current = chosen;
    if (chosen) void load(chosen);
  }, [chosen, load]);

  useEffect(() => {
    let live = true;
    const queue = [...COURT_LISTS];
    const lane = async () => {
      for (let next = queue.shift(); live && next; next = queue.shift()) {
        await load(next);
        if (first.current) await load(first.current);
      }
    };
    void lane();
    void lane();
    return () => {
      live = false;
    };
  }, [load]);

  const retry = () => {
    failed.forEach((list) => started.current.delete(list));
    setFailed([]);
    failed.forEach((list) => void load(list));
  };

  const all = useMemo(() => Object.values(lists).flat().sort(newestFirst), [lists]);
  return { all, loaded: lists, failed, retry };
}

/** The rows (title, court, date) of these judgments. Only the lists that hold them are fetched, and each fills in as it arrives. */
export function useJudgmentRows(ids: string[]): { rows: Map<string, OfficialJudgment>; loading: boolean } {
  const key = ids.join(' ');
  const [rows, setRows] = useState<Map<string, OfficialJudgment>>(new Map());
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const wanted = new Set(key.split(' '));
    const need = new Set([...wanted].map(listOfId).filter((x) => x !== null));
    let left = need.size;
    setLoading(left > 0);
    for (const list of need) {
      loadCourtList(list)
        .then((all) => {
          const found = all.filter((j) => wanted.has(j.id));
          if (live) setRows((prev) => new Map([...prev, ...found.map((j) => [j.id, j] as const)]));
        })
        .catch(() => {}) // the judgment is still linked, by its id
        .finally(() => {
          left--;
          if (live && left === 0) setLoading(false);
        });
    }
    return () => {
      live = false;
    };
  }, [key]);
  return { rows, loading };
}
