'use client';

import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { btn, Card, CardTitle, inputCls } from '../../../components/ui';
import { friendlyError } from '../../../lib/cloud/client';
import { errorText } from '../../../components/ui/errorText';
import {
  billingInfo, myPayments, PAY_METHODS, priceFor, rupees, submitPayment, TERMS,
  type BillingInfo, type Payment, type PayMethod,
} from '../../../lib/cloud/payments';
import { formatDate } from '../../../lib/dates';
import { useLang } from '../../../lib/i18n';
import { PLAN_IDS, PLANS, planTooSmall, type Plan } from '../../../lib/plans';
import { useInPlayApp } from '../../../lib/playStore';

/**
 * Pay for the plan by Easypaisa, JazzCash or bank transfer: the lawyer sends the money to the account the
 * operator set, types the transaction ID, and the operator approves it (supabase/payments.sql).
 * Hidden until the operator has set at least one price, and always inside the Play Store app (lib/playStore.ts).
 */
export function PayCard({ chamberId, plan, members, senior }: { chamberId: string; plan: Plan; members: number; senior: boolean }) {
  const { t } = useLang();
  const [info, setInfo] = useState<BillingInfo | null>(null);
  /** What this chamber has paid; null until the server has said so once. */
  const [paid, setPaid] = useState<{ paidUntil: string | null; payments: Payment[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState<Plan>(plan);
  const [months, setMonths] = useState(1);
  const [method, setMethod] = useState<PayMethod>('easypaisa');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const play = useInPlayApp();
  const planName = (p: Plan) => t(`plan.${p}`, undefined, PLANS[p].name);
  const monthsText = (n: number) => (n === 1 ? t('lim.month') : t('lim.months', { n }));

  // What could not be fetched keeps its last known value: never "nothing paid yet" because of a dropped connection.
  const load = async () => {
    const [b, mine] = await Promise.allSettled([billingInfo(), myPayments(chamberId)]);
    if (b.status === 'fulfilled') setInfo(b.value);
    if (mine.status === 'fulfilled') setPaid(mine.value);
    setFailed(b.status === 'rejected' || mine.status === 'rejected');
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chamberId]);
  // The plan was changed on the card above: pay for that one.
  useEffect(() => setPick(plan), [plan]);

  const forSale = PLAN_IDS.filter((p) => info?.prices[p]);
  if (play || !info || !forSale.length) return null;

  const terms = TERMS.filter((m) => info.terms[String(m)] !== undefined);
  const amount = priceFor(info, pick, months);
  const tooSmall = planTooSmall(pick, members, t);
  const smaller = PLANS[pick].seats < PLANS[plan].seats;
  const paidUntil = paid?.paidUntil;
  const active = paidUntil && new Date(paidUntil) > new Date();
  const payments = paid?.payments ?? [];
  const pending = payments.filter((p) => p.status === 'pending');

  const send = async () => {
    setBusy(true);
    setErr('');
    try {
      await submitPayment(chamberId, pick, months, method, reference);
      setReference('');
      setSent(true);
      await load();
    } catch (x) {
      setErr(errorText(friendlyError(x), t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardTitle>{t('pay.title', undefined, 'Pay for your plan')}</CardTitle>
      {paid && (
        <p className="text-sm text-ink-soft">
          {active
            ? t('pay.paidUntil', { date: formatDate(paidUntil) })
            : t('pay.notPaid', undefined, 'Pay by Easypaisa, JazzCash or bank transfer. We switch your plan on as soon as we have checked the payment, usually the same day.')}
        </p>
      )}
      {failed && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {t('pay.loadFailed')}{' '}
          <button type="button" className="font-medium underline" onClick={() => void load()}>
            {t('pay.retry')}
          </button>
        </p>
      )}

      {payments.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-sm" aria-label={t('pay.history', undefined, 'Your payments')}>
          {payments.slice(0, 5).map((p) => (
            <li key={p.id} className="flex items-start gap-2">
              {p.status === 'approved' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden />
              ) : p.status !== 'pending' ? (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
              ) : (
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-bronze" aria-hidden />
              )}
              <span>
                {rupees(p.amount)} · {planName(p.plan)} · {monthsText(p.months)} · {formatDate(p.createdAt)} ·{' '}
                <span className="font-medium">{t(`pay.status.${p.status}`)}</span>
                {p.note && <span className="block text-xs text-ink-soft">{p.note}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {!paid ? null : senior ? (
        <div className="mt-4 space-y-3">
          <div>
            <p className="mb-1 text-sm font-medium">{t('pay.plan', undefined, 'Plan')}</p>
            <div className="flex flex-wrap gap-2">
              {forSale.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={pick === p}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${pick === p ? 'border-bronze bg-bronze/10 font-semibold' : 'border-line'}`}
                  onClick={() => setPick(p)}
                >
                  {planName(p)} · {rupees(info.prices[p] ?? 0)}/{t('pay.month', undefined, 'month')}
                </button>
              ))}
            </div>
            {tooSmall ? (
              <p className="mt-1 text-xs text-danger">{tooSmall}</p>
            ) : (
              smaller && <p className="mt-1 text-xs text-danger">{t('pay.smaller', { now: planName(plan), plan: planName(pick) })}</p>
            )}
            {active && pick !== plan && !tooSmall && <p className="mt-1 text-xs text-ink-soft">{t('pay.moves')}</p>}
          </div>

          <div>
            <p className="mb-1 text-sm font-medium">{t('pay.for', undefined, 'For')}</p>
            <div className="flex flex-wrap gap-2">
              {terms.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={months === m}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${months === m ? 'border-bronze bg-bronze/10 font-semibold' : 'border-line'}`}
                  onClick={() => setMonths(m)}
                >
                  {monthsText(m)}
                  {info.terms[String(m)] ? ` (−${info.terms[String(m)]}%)` : ''}
                </button>
              ))}
            </div>
          </div>

          {amount !== null && (
            <div className="rounded-xl border border-bronze/30 bg-bronze/5 p-3 text-sm">
              <p>
                {t('pay.send', undefined, 'Send')} <span className="text-lg font-bold">{rupees(amount)}</span> {t('pay.to', undefined, 'to:')}
              </p>
              <p className="mt-1 whitespace-pre-line font-medium">{info.payTo || t('pay.noAccount', undefined, 'Payment details coming soon.')}</p>
            </div>
          )}

          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t('pay.method', undefined, 'Paid by')}</span>
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
              {PAY_METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {t(`pay.method.${m.id}`, undefined, m.name)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t('pay.reference', undefined, 'Transaction ID (TID) from your receipt')}</span>
            <input className={inputCls} value={reference} maxLength={60} onChange={(e) => setReference(e.target.value)} placeholder={t('pay.referenceEg')} />
          </label>
          {err && (
            <p role="alert" className="text-xs text-danger">
              {err}
            </p>
          )}
          {sent && !err && (
            <p role="status" className="text-xs text-ok">
              {t('pay.sent', undefined, 'Thank you. We will check the payment and switch your plan on.')}
            </p>
          )}
          <button
            type="button"
            className={`${btn.primary} w-full`}
            disabled={busy || amount === null || !!tooSmall || reference.trim().length < 4 || pending.length >= 3 || !info.payTo}
            onClick={() => void send()}
          >
            {busy ? t('pay.sending', undefined, 'Sending…') : t('pay.iPaid', undefined, 'I have paid')}
          </button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-ink-soft">{t('pay.seniorOnly', undefined, 'Only a senior can pay for the chamber.')}</p>
      )}
    </Card>
  );
}
