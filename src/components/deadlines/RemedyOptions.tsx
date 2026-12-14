'use client';

import { REMEDY_UR } from '../../data/urduNames';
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
