'use client';

import { Check, Copy, Gift, MessageCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { btn, Card, CardTitle, inputCls } from '../../../components/ui';
import { billingInfo } from '../../../lib/cloud/payments';
import { myReferrals, referralLink, type Referrals } from '../../../lib/cloud/referrals';
import { useLang } from '../../../lib/i18n';
import { waLink } from '../../../lib/whatsapp';

/**
 * "Bring a lawyer, get a month free" (supabase/referrals.sql). Seniors only, and only once plans are on sale:
 * a free month means nothing before that.
 */
export function ReferCard({ chamberId, senior }: { chamberId: string; senior: boolean }) {
  const { t } = useLang();
  const [r, setR] = useState<Referrals | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!senior) return;
    let live = true;
    void (async () => {
      try {
        const info = await billingInfo();
        if (!info || !Object.values(info.prices ?? {}).some(Boolean)) return;
        const mine = await myReferrals(chamberId);
        if (live) setR(mine);
      } catch {
        /* no card */
      }
    })();
    return () => {
      live = false;
    };
  }, [chamberId, senior]);

  if (!senior || !r) return null;
  const link = referralLink(r.code);
  const message = t(
    'ref.message',
    { link },
    `I keep my cases, hearings and cause lists in Wakeel Pro. Try it here: ${link}\n\nمیرے مقدمات، پیشیاں اور کاز لسٹیں Wakeel Pro میں ہیں۔ آپ بھی آزمائیں: ${link}`,
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the link is selectable */
    }
  };

  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Gift className="h-5 w-5 text-bronze" /> {t('ref.title', undefined, 'Bring a lawyer, get a month free')}
        </span>
      </CardTitle>
      <p className="-mt-2 mb-3 text-sm text-ink-soft">
        {t('ref.help', undefined, 'Share your link. When a chamber that signs up with it makes its first payment, your chamber gets one month free.')}
      </p>
      <div className="flex flex-wrap gap-2">
        <input className={`${inputCls} min-w-0 flex-1 font-mono text-xs`} readOnly value={link} aria-label={t('ref.linkAria', undefined, 'Your referral link')} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className={btn.ghost} onClick={() => void copy()}>
          {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />} {copied ? t('ref.copied', undefined, 'Copied') : t('ref.copy', undefined, 'Copy')}
        </button>
        <a className={btn.bronze} href={waLink(undefined, message)} target="_blank" rel="noopener noreferrer">
          <MessageCircle className="h-4 w-4" /> {t('ref.whatsapp', undefined, 'Share on WhatsApp')}
        </a>
      </div>
      <p className="mt-3 text-xs text-ink-soft">
        {t('ref.stats', { joined: r.joined, paid: r.paid, days: r.days ?? r.months * 30 }, `${r.joined} joined with your link · ${r.paid} paid · ${r.days ?? r.months * 30} free days earned`)}
      </p>
    </Card>
  );
}
