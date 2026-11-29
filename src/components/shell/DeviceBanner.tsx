'use client';

import { HardDrive, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useLang } from '../../lib/i18n';
import { useCloud } from './CloudProvider';

const HIDE = 'lb.deviceBanner';

/** Not signed in: the practice lives only in this browser. Say so, and offer an account. */
export function DeviceBanner() {
  const { t } = useLang();
  const { view } = useCloud();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(window.sessionStorage.getItem(HIDE) === 'off');
    } catch {
      setHidden(false);
    }
  }, []);
  if (view !== 'off' || hidden) return null;
  const linkCls = 'font-medium text-bronze underline-offset-2 hover:underline';
  return (
    <div className="flex items-center gap-3 border-b border-bronze/25 bg-bronze/10 px-4 py-2 text-sm text-ink lg:px-8">
      <HardDrive className="h-4 w-4 shrink-0 text-bronze" aria-hidden />
      <p className="min-w-0 flex-1">
        {t('device.text')}{' '}
        <Link href="/signup/" className={linkCls}>
          {t('device.signup')}
        </Link>
        {' · '}
        <Link href="/login/" className={linkCls}>
          {t('device.login')}
        </Link>
      </p>
      <button
        onClick={() => {
          setHidden(true);
          try {
            window.sessionStorage.setItem(HIDE, 'off');
          } catch {
            /* ignore */
          }
        }}
        className="rounded p-1 text-ink-soft hover:bg-bronze/10"
        aria-label={t('device.hide')}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
