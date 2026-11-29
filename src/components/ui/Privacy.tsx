'use client';

/**
 * Sharing with the chamber, in three small pieces used by every add/edit form and list:
 *  - <ShareSwitch>: "Share with chamber" (or "Share with firm"), on by default; off keeps the item private.
 *  - <LockBadge>:   "Only you", next to a private item wherever it is listed.
 *  - <ScheduleToggle>: "My schedule" / "Chamber schedule" on Dashboard and Today.
 * All of it appears only in a signed-in Chamber or Firm (never Solo, never a practice kept on this device).
 */
import { Lock } from 'lucide-react';
import { useId, useSyncExternalStore } from 'react';
import { useLang } from '../../lib/i18n';
import { setSchedule, usePersonal } from '../../lib/personal';
import { privateStatus, subscribePrivate, type PrivateStatus } from '../../lib/privateData';
import { isPrivateItem, type ScheduleView } from '../../lib/privateSplit';
import { useRole } from '../shell/RoleProvider';
import type { Db } from '../../types';

/** Whether sharing choices apply here (a signed-in Chamber or Firm), and which word to use. */
export function useSharing(): { available: boolean; firm: boolean; status: PrivateStatus } {
  const { cloud, plan } = useRole();
  const status = useSyncExternalStore(subscribePrivate, privateStatus, () => 'off' as PrivateStatus);
  return { available: cloud && plan !== 'solo', firm: plan === 'firm', status };
}

/**
 * "Share with chamber" switch. `shared` true = everyone in the chamber sees it (the default).
 * `lockedByCase`: the item belongs to a private case, so it is private and the switch cannot turn it on.
 * Renders nothing outside a Chamber or Firm.
 */
export function ShareSwitch({
  shared,
  onChange,
  lockedByCase = false,
  kind = 'item',
  className = '',
}: {
  shared: boolean;
  onChange: (shared: boolean) => void;
  lockedByCase?: boolean;
  /** 'case' explains that everything in the case goes with it. */
  kind?: 'item' | 'case';
  className?: string;
}) {
  const { t } = useLang();
  const { available, firm, status } = useSharing();
  const id = useId();
  if (!available) return null;
  const on = shared && !lockedByCase;
  const hint = lockedByCase
    ? t('share.lockedCase')
    : on
      ? t(firm ? 'share.on.firm' : 'share.on.chamber')
      : t(kind === 'case' ? 'share.offCase' : 'share.off');
  return (
    <div className={`rounded-xl border border-line bg-cream/40 px-3 py-2.5 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="cursor-pointer text-sm font-medium">
          {t(firm ? 'share.label.firm' : 'share.label.chamber')}
        </label>
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-checked={on}
          aria-describedby={`${id}-hint`}
          checked={on}
          disabled={lockedByCase}
          onChange={(e) => onChange(e.target.checked)}
          className="h-5 w-5 shrink-0 cursor-pointer accent-bronze disabled:cursor-not-allowed"
        />
      </div>
      <p id={`${id}-hint`} className="mt-1 flex items-start gap-1.5 text-xs text-ink-soft">
        {!on && <Lock className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />}
        <span>
          {hint}
          {!on && status === 'device' ? ` ${t('share.deviceOnly')}` : ''}
        </span>
      </p>
    </div>
  );
}

/** "Only you" next to a private item. Pass `db` to also catch items private through their case. */
export function LockBadge({ item, db }: { item: { private?: boolean; caseId?: string }; db?: Pick<Db, 'cases'> }) {
  const { t } = useLang();
  const priv = db ? isPrivateItem(item, db) : !!item.private;
  if (!priv) return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-night/10 px-2 py-0.5 text-[11px] font-medium text-ink ring-1 ring-inset ring-night/15"
      title={t('private.badgeTitle')}
    >
      <Lock className="h-3 w-3" aria-hidden />
      {t('private.badge')}
    </span>
  );
}

/** The schedule this person chose (Chamber and Firm only; otherwise everything is shown, as before). */
export function useSchedule(): { available: boolean; view: ScheduleView; setView: (v: ScheduleView) => void } {
  const { available } = useSharing();
  const p = usePersonal();
  return { available, view: available ? p.schedule : 'chamber', setView: setSchedule };
}

/** Two options: "My schedule" / "Chamber schedule" (or "Firm schedule"). Renders nothing outside a Chamber or Firm. */
export function ScheduleToggle({ className = '' }: { className?: string }) {
  const { t } = useLang();
  const { firm } = useSharing();
  const { available, view, setView } = useSchedule();
  const name = useId();
  if (!available) return null;
  const opts: { v: ScheduleView; label: string; hint: string }[] = [
    { v: 'mine', label: t('schedule.mine'), hint: t('schedule.mineHint') },
    { v: 'chamber', label: t(firm ? 'schedule.firm' : 'schedule.chamber'), hint: t(firm ? 'schedule.firmHint' : 'schedule.chamberHint') },
  ];
  return (
    <fieldset className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      <legend className="sr-only">{t('schedule.label')}</legend>
      <div className="inline-flex rounded-xl border border-line bg-paper p-1 shadow-[var(--elev-1)]">
        {opts.map((o) => {
          const on = view === o.v;
          return (
            <label
              key={o.v}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-sm font-medium transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-bronze ${
                on ? 'bg-night text-ivory' : 'text-ink hover:bg-line/50'
              }`}
            >
              <input type="radio" name={name} value={o.v} checked={on} onChange={() => setView(o.v)} className="sr-only" />
              {o.label}
            </label>
          );
        })}
      </div>
      <span className="text-xs text-ink-soft">{opts.find((o) => o.v === view)?.hint}</span>
    </fieldset>
  );
}
