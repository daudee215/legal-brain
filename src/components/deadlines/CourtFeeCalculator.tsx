'use client';

import { ExternalLink, Landmark } from 'lucide-react';
import { useState } from 'react';
import { FEE_KINDS, type FeeKind, ICT_COURT_FEES, islamabadCourtFee, PUNJAB_COURT_FEES, punjabCourtFee } from '../../lib/courtFee';
import { formatDate } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { Card, CardTitle, inputCls } from '../ui';

const rs = (n: number) => `Rs ${n.toLocaleString('en-PK', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Court fee on a plaint, appeal or review in Punjab or Islamabad, from the official texts of the Court Fees Act, 1870. */
export function CourtFeeCalculator() {
  const { t } = useLang();
  const [kind, setKind] = useState<FeeKind>('plaint');
  const [place, setPlace] = useState<'punjab' | 'ict'>('punjab');
  const ict = place === 'ict';
  const rules = ict ? ICT_COURT_FEES : PUNJAB_COURT_FEES;
  const [value, setValue] = useState('');
  const amount = Number(value.replace(/[,\s]/g, ''));
  const result = value.trim() && Number.isFinite(amount) && amount >= 0 ? (ict ? islamabadCourtFee : punjabCourtFee)(amount, kind) : null;
  const halved = kind === 'possession-s9' || kind === 'review-early';

  return (
    <Card className="mt-6 max-w-3xl">
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Landmark className="h-5 w-5 text-bronze" aria-hidden /> {t('fee.title')}
        </span>
      </CardTitle>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">{t('fee.place')}</span>
          <select className={inputCls} value={place} onChange={(e) => setPlace(e.target.value as 'punjab' | 'ict')}>
            <option value="punjab">{t('fee.place.punjab')}</option>
            <option value="ict">{t('fee.place.ict')}</option>
          </select>
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">{t('fee.kind')}</span>
          <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as FeeKind)}>
            {FEE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {t(`fee.kind.${k.id}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">{t('fee.value')}</span>
          <input inputMode="decimal" className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} placeholder="500000" />
        </label>
      </div>
      {result && (
        <div className="mt-6 rounded-2xl bg-night p-6 text-ivory" aria-live="polite">
          <p className="text-sm text-ivory/70">{t('fee.result')}</p>
          <p className="mt-1 font-serif text-4xl font-bold text-ivory">{rs(result.fee)}</p>
          <p className="mt-1 text-sm text-ivory/70">
            {halved ? t('fee.half', { full: result.fullFee.toLocaleString('en-PK') }) : t(ict ? 'fee.rateIct' : 'fee.rate')} · {result.basis}
          </p>
          {result.capped && <p className="mt-2 text-sm text-ivory/80">{t(ict ? 'fee.cappedIct' : 'fee.capped')}</p>}
          {result.mayBeExempt && <p className="mt-2 text-sm text-ivory/80">{t('fee.exempt')}</p>}
        </div>
      )}
      <p className="mt-4 text-xs text-ink-soft">
        {t(ict ? 'fee.sourceIct' : 'fee.source', { date: formatDate(rules.checked) })}{' '}
        <a href={rules.source} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-bronze hover:underline">
          {t('fee.official')} <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      </p>
    </Card>
  );
}
