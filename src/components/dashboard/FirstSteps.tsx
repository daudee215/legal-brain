'use client';

import { CheckCircle2, Circle, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRole } from '../shell/RoleProvider';
import { Card, CardTitle } from '../ui';
import { cloudEnabled } from '../../lib/cloud/client';
import { firstSteps, type Step } from '../../lib/firstSteps';
import { useLang } from '../../lib/i18n';
import { setHidden, usePersonal } from '../../lib/personal';
import { currentSubscription, savedPrefs } from '../../lib/push';
import { listMembers } from '../../lib/repo';
import { getDb, getMode } from '../../lib/store';
import { useData } from '../../lib/useData';

/** The first week's checklist for a senior. It ticks itself off, and disappears when done or hidden. */
export function FirstSteps() {
  const { t } = useLang();
  const { role, plan } = useRole();
  const personal = usePersonal();
  const [remindersOn, setRemindersOn] = useState(false);
  const online = cloudEnabled && getMode() === 'cloud';
  const shown = role === 'senior' && !personal.hidden.includes('firstSteps');
  useEffect(() => {
    if (!online || !shown) return;
    // On means the server has this phone, as on the reminders card; the browser's permission stays given after they are
    // switched off. When the server cannot be asked, the phone's own subscription answers.
    savedPrefs()
      .catch(() => currentSubscription())
      .then((on) => setRemindersOn(!!on))
      .catch(() => {
        /* no notifications on this browser */
      });
  }, [online, shown]);
  const team = online && plan !== 'solo';
  const steps = useData(async () => firstSteps({ ...getDb(), members: await listMembers() }, { team, remindersOn }), [team, remindersOn]);

  if (!shown || !steps) return null;
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const label = (s: Step) => t(`fs.${s.id}`);

  return (
    <Card>
      <CardTitle
        action={
          <button type="button" className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink" aria-label={t('fs.hideAria')} onClick={() => setHidden('firstSteps', true)}>
            <X className="h-4 w-4" aria-hidden /> {t('fs.hide')}
          </button>
        }
      >
        {t('fs.title')} <span className="text-sm font-normal text-ink-soft">{t('fs.progress', { done, total: steps.length })}</span>
      </CardTitle>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-line/60" aria-hidden>
        <div className="h-full rounded-full bg-bronze transition-all" style={{ width: `${(100 * done) / steps.length}%` }} />
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {steps.map((s) => (
          <li key={s.id}>
            {s.done ? (
              <span className="flex items-start gap-2 text-sm text-ink-soft line-through decoration-ink-soft/40">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden /> {label(s)}
              </span>
            ) : (
              <Link href={s.href} className="flex items-start gap-2 text-sm font-medium hover:text-bronze">
                <Circle className="mt-0.5 h-4 w-4 shrink-0 text-bronze" aria-hidden /> {label(s)}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
