'use client';

import { Check, Loader2, Wallet, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { friendlyError } from '../../lib/cloud/client';
import {
  adminDecidePayment, adminPayments, adminSetBilling, billingInfo, PAY_METHODS, rupees, TERMS,
  type AdminPayment, type BillingInfo,
} from '../../lib/cloud/payments';
import { PLAN_IDS, PLANS } from '../../lib/plans';
import { btn, Card, CardTitle, inputCls } from '../ui';

const methodName = (id: string) => PAY_METHODS.find((m) => m.id === id)?.name ?? id;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

/** Operator: prices, where lawyers pay, and the queue of "I have paid" claims to check against the account. */
export function AdminPaymentsCard() {
  const [info, setInfo] = useState<BillingInfo | null>(null);
  const [missing, setMissing] = useState(false);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [terms, setTerms] = useState<Record<string, string>>({});
  const [payTo, setPayTo] = useState('');
  const [queue, setQueue] = useState<AdminPayment[]>([]);
  const [show, setShow] = useState<'pending' | 'all'>('pending');
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const b = await billingInfo();
    if (!b) {
      setMissing(true);
      return;
    }
    setInfo(b);
    setPrices(Object.fromEntries(PLAN_IDS.map((p) => [p, b.prices[p] ? String(b.prices[p]) : ''])));
    setTerms(Object.fromEntries(TERMS.map((m) => [String(m), b.terms[String(m)] !== undefined ? String(b.terms[String(m)]) : ''])));
    setPayTo(b.payTo);
    try {
      setQueue(await adminPayments(show));
    } catch (x) {
      setErr(friendlyError(x));
    }
  }, [show]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async () => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const p = Object.fromEntries(Object.entries(prices).filter(([, v]) => v.trim()).map(([k, v]) => [k, Number(v)]));
      const t = Object.fromEntries(Object.entries(terms).filter(([, v]) => v.trim()).map(([k, v]) => [k, Number(v)]));
      if (Object.values(p).some((v) => !Number.isFinite(v) || v <= 0)) throw new Error('Prices must be whole rupees above 0.');
      if (Object.values(t).some((v) => !Number.isFinite(v) || v < 0 || v > 50)) throw new Error('Discounts must be 0 to 50 percent.');
      await adminSetBilling({ prices: p, payTo: payTo.trim(), terms: t });
      setMsg('Saved. Lawyers see these prices on their Chamber page.');
      await load();
    } catch (x) {
      setErr(friendlyError(x));
    } finally {
      setBusy(false);
    }
  };

  const decide = async (id: number, approve: boolean) => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await adminDecidePayment(id, approve, notes[id] ?? '');
      setMsg(approve ? 'Approved: the plan is on and the paid-until date moved forward.' : 'Marked as not accepted; the lawyer sees your note.');
      await load();
    } catch (x) {
      setErr(friendlyError(x));
    } finally {
      setBusy(false);
    }
  };

  if (missing) {
    return (
      <Card>
        <CardTitle>Payments</CardTitle>
        <p className="mt-2 text-sm text-ink-soft">Run supabase/payments.sql in the Supabase SQL editor to switch payments on.</p>
      </Card>
    );
  }
  if (!info) return null;

  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Wallet className="h-4 w-4" aria-hidden /> Payments
        </span>
      </CardTitle>

      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <p className="text-sm font-medium">Price per month (PKR). Leave empty to not sell a plan yet.</p>
          <div className="grid grid-cols-3 gap-2">
            {PLAN_IDS.map((p) => (
              <label key={p} className="text-xs">
                <span className="mb-1 block">{PLANS[p].name}</span>
                <input className={inputCls} inputMode="numeric" value={prices[p] ?? ''} onChange={(e) => setPrices({ ...prices, [p]: e.target.value.replace(/\D/g, '') })} />
              </label>
            ))}
          </div>
          <p className="text-sm font-medium">Months on sale, with discount %. Leave empty to not offer.</p>
          <div className="grid grid-cols-4 gap-2">
            {TERMS.map((m) => (
              <label key={m} className="text-xs">
                <span className="mb-1 block">{m} {m === 1 ? 'month' : 'months'}</span>
                <input className={inputCls} inputMode="numeric" value={terms[String(m)] ?? ''} onChange={(e) => setTerms({ ...terms, [String(m)]: e.target.value.replace(/\D/g, '') })} />
              </label>
            ))}
          </div>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Where lawyers pay (shown to them as written)</span>
            <textarea
              className={`${inputCls} min-h-24`}
              value={payTo}
              maxLength={2000}
              onChange={(e) => setPayTo(e.target.value)}
              placeholder={'Easypaisa: 03xx xxxxxxx (Account title)\nBank: Meezan Bank, IBAN PKxx …, Account title'}
            />
          </label>
          <button type="button" className={btn.primary} disabled={busy} onClick={() => void saveSettings()}>
            Save prices
          </button>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium">{show === 'pending' ? `Waiting to be checked (${queue.length})` : `All payments (${queue.length})`}</p>
            <button type="button" className="text-xs text-bronze underline" onClick={() => setShow(show === 'pending' ? 'all' : 'pending')}>
              {show === 'pending' ? 'Show all' : 'Show waiting only'}
            </button>
          </div>
          {queue.length === 0 ? (
            <p className="text-sm text-ink-soft">Nothing here.</p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {queue.map((p) => (
                <li key={p.id} className="py-2">
                  <p className="font-medium">
                    {rupees(p.amount)} · {methodName(p.method)} · TID <span className="font-mono">{p.reference}</span>
                  </p>
                  <p className="text-xs text-ink-soft">
                    {p.chamber} ({p.payer} {p.email}) · {PLANS[p.plan].name}, {p.months} mo · now {PLANS[p.currentPlan]?.name ?? p.currentPlan}, paid until {day(p.paidUntil)} · {day(p.createdAt)}
                  </p>
                  {p.status === 'pending' && p.referrer ? (
                    <p className="mt-1 text-xs font-medium text-ok">
                      Referred by {p.referrer}
                      {p.referrerEmails ? ` (${p.referrerEmails})` : ''}:{' '}
                      {p.referralDays ? `approving gives them ${p.referralDays} free day${p.referralDays === 1 ? '' : 's'}.` : 'no free days (they have not paid yet, or their yearly limit is used).'}
                      {p.referrerEmails && p.email && p.referrerEmails.toLowerCase().includes(p.email.toLowerCase()) ? ' Same email on both sides.' : ''}
                    </p>
                  ) : null}
                  {p.status === 'pending' ? (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        className={`${inputCls} flex-1`}
                        placeholder="Note to the lawyer (optional)"
                        value={notes[p.id] ?? ''}
                        onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })}
                      />
                      <button type="button" className={btn.bronze} disabled={busy} onClick={() => void decide(p.id, true)} aria-label={`Approve payment ${p.reference}`}>
                        <Check className="h-4 w-4" aria-hidden /> Approve
                      </button>
                      <button type="button" className={btn.ghost} disabled={busy} onClick={() => void decide(p.id, false)} aria-label={`Reject payment ${p.reference}`}>
                        <X className="h-4 w-4" aria-hidden /> Reject
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs">
                      {p.status === 'approved' ? 'Approved' : 'Not accepted'} {day(p.decidedAt)} {p.note && `· ${p.note}`}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-ink-soft">Approve only after the money shows in the account with the same TID.</p>
        </div>
      </div>

      {busy && <Loader2 className="mt-2 h-4 w-4 animate-spin" aria-label="Working" />}
      {msg && <p role="status" className="mt-2 text-sm text-ok">{msg}</p>}
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
    </Card>
  );
}
