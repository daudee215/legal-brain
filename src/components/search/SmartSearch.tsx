'use client';

import { Sparkles } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLang } from '../../lib/i18n';
import {
  getSmartState,
  prepareSmartSearch,
  semanticSearch,
  semanticSearchIfReady,
  smartMeta,
  smartModelCached,
  subscribeSmart,
  type SearchSet,
  type SemanticHit,
  type SmartState,
} from '../../lib/semantic/client';

const SERVER_STATE: SmartState = { status: 'idle', loaded: 0, total: 0 };
export const useSmartState = () => useSyncExternalStore(subscribeSmart, getSmartState, () => SERVER_STATE);

const PREF = 'lb.smartSearch';

/** The Smart search switch, remembered on this device. */
export function useSmartPref(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      setOn(window.localStorage.getItem(PREF) === '1');
    } catch {
      /* storage blocked: starts off */
    }
  }, []);
  const change = (v: boolean) => {
    setOn(v);
    try {
      window.localStorage.setItem(PREF, v ? '1' : '0');
    } catch {
      /* not remembered */
    }
  };
  return [on, change];
}

/** True once we know the model is already on this device (no download needed to use it). */
export function useSmartCached(): boolean {
  const [cached, setCached] = useState(false);
  const { status } = useSmartState();
  useEffect(() => {
    let live = true;
    smartModelCached().then((c) => live && setCached(c));
    return () => {
      live = false;
    };
  }, []);
  return cached || status === 'ready';
}

/**
 * Items of `set` closest in meaning to `query` (debounced). `mode` 'on' may start the one-time download;
 * 'auto' only runs when the model is already here; 'off' never runs. Null = no meaning results (use keywords).
 */
export function useSmartHits(set: SearchSet, query: string, mode: 'on' | 'auto' | 'off', k = 150): { hits: SemanticHit[] | null; searching: boolean } {
  const [res, setRes] = useState<{ q: string; hits: SemanticHit[] | null } | null>(null);
  const [searching, setSearching] = useState(false);
  const { status } = useSmartState();
  const q = query.trim();
  const active = mode !== 'off' && q.length >= 3 && !(status === 'unavailable');
  useEffect(() => {
    if (!active) {
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      (mode === 'on' ? semanticSearch(set, q, k) : semanticSearchIfReady(set, q, k)).then((hits) => {
        if (!live) return;
        setRes({ q, hits });
        setSearching(false);
      });
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [active, mode, set, q, k]);
  return { hits: active && res?.q === q ? res.hits : null, searching: active && searching };
}

/** "Matched by meaning" hint on a result that keyword search alone would not have found. */
export function MeaningBadge() {
  const { t } = useLang();
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-bronze/15 px-2 py-0.5 text-xs font-medium text-bronze">
      <Sparkles className="h-3 w-3" aria-hidden />
      {t('smart.matched')}
    </span>
  );
}

const mb = (bytes: number) => Math.max(1, Math.round(bytes / 1e6));

/** The switch, with what it does, the one-time download and its progress, or why it can't run here. */
export function SmartSearchToggle({ on, onChange, searching = false }: { on: boolean; onChange: (on: boolean) => void; searching?: boolean }) {
  const { t } = useLang();
  const s = useSmartState();
  const cached = useSmartCached();
  const [size, setSize] = useState(0);
  useEffect(() => {
    smartMeta().then((m) => setSize(m?.downloadBytes ?? 0));
  }, []);

  let message = '';
  if (s.status === 'unavailable') message = t(s.reason === 'device' ? 'smart.unavailableDevice' : 'smart.unavailableFailed');
  else if (on && s.status === 'loading')
    message = s.total ? t('smart.preparing', { mb: mb(s.total), pct: Math.floor((100 * s.loaded) / s.total) }) : t('smart.preparingCached');
  else if (on && searching) message = t('smart.searching');
  else if (on && s.status === 'ready') message = t('smart.on');

  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          aria-pressed={on}
          aria-describedby="smart-search-about"
          onClick={() => {
            if (!on && s.status === 'unavailable' && s.reason === 'failed') prepareSmartSearch();
            onChange(!on);
          }}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition ${on ? 'border-night bg-night text-ivory' : 'border-line bg-paper text-ink hover:bg-line/50'}`}
        >
          <Sparkles className="h-4 w-4" aria-hidden />
          {t('smart.toggle')}
        </button>
        <p id="smart-search-about" className="text-xs text-ink-soft">
          {t('smart.about')}
          {!cached && size > 0 && s.status !== 'unavailable' ? ` ${t('smart.firstUse', { mb: mb(size) })}` : ''}
        </p>
      </div>
      <div role="status" aria-live="polite" className="mt-1 text-xs text-ink-soft">
        {message && (
          <span className="inline-flex flex-wrap items-center gap-2">
            {message}
            {s.status === 'unavailable' && s.reason === 'failed' && on && (
              <button type="button" className="underline hover:text-ink" onClick={() => prepareSmartSearch()}>
                {t('smart.retry')}
              </button>
            )}
          </span>
        )}
      </div>
      {on && s.status === 'loading' && s.total > 0 && (
        <progress className="mt-1 h-1.5 w-full max-w-xs accent-bronze" max={s.total} value={s.loaded} aria-label={t('smart.progressAria')} />
      )}
    </div>
  );
}
