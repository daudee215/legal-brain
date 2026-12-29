'use client';

import { useLang } from '../../lib/i18n';
import { useLoadFailed } from '../../lib/useData';
import { btn } from './index';

/** Grey shapes while a page is read. When it cannot be read, says so instead of waiting for ever. */
export function Loading({ label = 'Loading…' }: { label?: string }) {
  const { t } = useLang();
  const failed = useLoadFailed();
  if (failed)
    return (
      <div role="alert" className="rounded-2xl border border-danger/40 bg-danger/5 p-5">
        <p className="font-semibold">{t('load.failed')}</p>
        <p className="mt-1 text-sm text-ink-soft">{t('load.failedBody')}</p>
        <button type="button" className={`${btn.bronze} mt-4`} onClick={() => window.location.reload()}>
          {t('load.again')}
        </button>
      </div>
    );
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label={label}>
      <div className="h-8 w-56 rounded-lg bg-line" />
      <div className="h-40 rounded-2xl bg-line/70" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="h-28 rounded-2xl bg-line/60" />
        <div className="h-28 rounded-2xl bg-line/60" />
      </div>
    </div>
  );
}
