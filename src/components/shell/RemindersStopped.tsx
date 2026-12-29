'use client';

import { BellOff } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useLang } from '../../lib/i18n';
import { currentSubscription, PUSH_CHANGE_EVENT, savedPrefs, updatePush } from '../../lib/push';
import { btn } from '../ui';
import { useCloud } from './CloudProvider';

const HIDDEN = 'lb.push.stopped.hidden';

/**
 * Looks after hearing reminders on a phone where they were turned on, for whoever is signed in.
 * - The server no longer has this phone's address (its push service refused it, or the browser changed it): nothing comes
 *   any more, so say it here. Closing the notice hides it until the address changes.
 * - The app's language was switched: the next reminders come in it too.
 */
export function RemindersStopped() {
  const { t, lang } = useLang();
  const { view } = useCloud();
  const [stopped, setStopped] = useState<string | null>(null);

  useEffect(() => {
    if (view !== 'on') return;
    let alive = true;
    // A little later: the saved language is read after the first paint, and the page itself comes first.
    const later = window.setTimeout(async () => {
      try {
        const address = (await currentSubscription())?.endpoint;
        const saved = address ? await savedPrefs() : null;
        if (!alive) return;
        setStopped(address && !saved && !hidden(address) ? address : null);
        if (saved && saved.lang !== lang) await updatePush({ ...saved, lang });
      } catch {
        /* no connection: next time */
      }
    }, 2000);
    // Turned on again (or off) on the account page: what this says is no longer true.
    const changed = () => setStopped(null);
    window.addEventListener(PUSH_CHANGE_EVENT, changed);
    return () => {
      alive = false;
      window.clearTimeout(later);
      window.removeEventListener(PUSH_CHANGE_EVENT, changed);
    };
  }, [view, lang]);

  if (view !== 'on' || !stopped) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 border-b border-danger/30 bg-danger/10 px-4 py-2.5 text-sm">
      <BellOff className="h-5 w-5 shrink-0 text-danger" aria-hidden />
      <p className="min-w-0 flex-1">{t('push.stopped')}</p>
      <Link href="/app/account/#reminders" className={btn.bronze} onClick={() => setStopped(null)}>
        {t('push.stoppedGo')}
      </Link>
      <button
        type="button"
        className="min-h-11 text-ink-soft hover:text-ink"
        onClick={() => {
          try {
            window.localStorage.setItem(HIDDEN, tail(stopped));
          } catch {
            /* storage unavailable: it comes back next time */
          }
          setStopped(null);
        }}
      >
        {t('push.nudgeHide')}
      </button>
    </div>
  );
}

/** Enough of an address to know it again, without keeping all of it. */
const tail = (address: string) => address.slice(-24);

function hidden(address: string): boolean {
  try {
    return window.localStorage.getItem(HIDDEN) === tail(address);
  } catch {
    return false;
  }
}
