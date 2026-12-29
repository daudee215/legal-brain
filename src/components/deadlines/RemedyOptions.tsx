'use client';

import { AlertTriangle } from 'lucide-react';
import { FROM_UR, REMEDY_UR } from '../../data/urduNames';
import { useLang } from '../../lib/i18n';
import { type Remedy, REMEDIES, REMEDY_KINDS } from '../../lib/limitation';

/** "90 days" / "90 دن", "6 months" / "6 ماہ", "3 years" / "3 سال". */
export function usePeriodLabel(): (r: Pick<Remedy, 'days' | 'months' | 'years'>) => string {
  const { t } = useLang();
  return (r) => {
    if (r.years) return r.years === 1 ? t('lim.year') : t('lim.years', { n: r.years });
    if (r.months) return r.months === 1 ? t('lim.month') : t('lim.months', { n: r.months });
    return t('lim.days', { n: r.days });
  };
}

/** The remedy's name in the screen language (Urdu where one is written, else English). */
export function useRemedyName(): (r: Pick<Remedy, 'id' | 'label'>) => string {
  const { lang } = useLang();
  return (r) => (lang === 'ur' && REMEDY_UR[r.id]) || r.label;
}

/** "Runs from: The date of the death": the event the period starts with, in the screen language. */
export function RunsFrom({ r }: { r: Pick<Remedy, 'from'> }) {
  const { t, lang } = useLang();
  const ur = lang === 'ur' ? FROM_UR[r.from] : undefined;
  return (
    <>
      {t('lim.runsFrom')}: {ur ? <span>{ur}</span> : <span dir="ltr" lang="en">{r.from}</span>}
    </>
  );
}

/** The law a remedy rests on and when its period starts, shown under every remedy picker. */
export function RemedyBasis({ r }: { r: Pick<Remedy, 'basis' | 'from'> }) {
  return (
    <span className="mt-1 block text-xs text-ink-soft">
      <span dir="ltr" lang="en">{r.basis}</span> · <RunsFrom r={r} />
    </span>
  );
}

/** Which cases the remedy is not for, where picking it wrongly would give a date that is too late. */
export function RemedyWarning({ r, className = '' }: { r: Pick<Remedy, 'warn'>; className?: string }) {
  const { t } = useLang();
  if (!r.warn) return null;
  return (
    <p role="note" className={`flex gap-2 rounded-lg border border-bronze/30 bg-bronze/10 px-3 py-2 text-xs text-ink ${className}`}>
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze" aria-hidden />
      <span>{t(`lim.warn.${r.warn}`)}</span>
    </p>
  );
}

/** The remedies as <option>s, grouped into appeals, applications and suits, for any remedy <select>. */
export function RemedyOptions() {
  const { t } = useLang();
  const period = usePeriodLabel();
  const name = useRemedyName();
  return (
    <>
      {REMEDY_KINDS.map((g) => (
        <optgroup key={g.kind} label={t(`lim.group.${g.kind}`, undefined, g.label)}>
          {REMEDIES.filter((r) => r.kind === g.kind).map((r) => (
            <option key={r.id} value={r.id}>
              {name(r)} — {period(r)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
