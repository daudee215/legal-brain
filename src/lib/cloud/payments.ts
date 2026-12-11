/** Paying for a plan by bank transfer / Easypaisa / JazzCash, approved by the operator (supabase/payments.sql). */
import type { Plan } from '../plans';
import { supabase } from './client';

export type PayMethod = 'bank' | 'easypaisa' | 'jazzcash' | 'other';
export const PAY_METHODS: { id: PayMethod; name: string }[] = [
  { id: 'easypaisa', name: 'Easypaisa' },
  { id: 'jazzcash', name: 'JazzCash' },
  { id: 'bank', name: 'Bank transfer' },
  { id: 'other', name: 'Other' },
];
export const TERMS = [1, 3, 6, 12] as const;

/** Prices in PKR per month, where to pay, and the discount (percent) per number of months on sale. */
export type BillingInfo = { prices: Partial<Record<Plan, number>>; payTo: string; terms: Record<string, number> };
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type Payment = {
  id: number;
  plan: Plan;
  months: number;
  amount: number;
  method: PayMethod;
  reference: string;
  status: PaymentStatus;
  note: string;
  createdAt: string;
  decidedAt: string | null;
};
export type AdminPayment = Payment & {
  chamberId: string;
  chamber: string;
  currentPlan: Plan;
  paidUntil: string | null;
  payer: string;
  email: string;
  /** The chamber that referred this one, when approving may give it free days (supabase/referrals.sql). */
  referrer?: string | null;
  /** That chamber's seniors' emails, so one person on both sides stands out. */
  referrerEmails?: string | null;
  /** Free days approving this payment would give the referrer (0 when it has not paid or its yearly limit is used). */
  referralDays?: number | null;
};

/** Same sum as public.plan_price: monthly price × months, less the term discount, rounded. */
export function priceFor(info: BillingInfo | null, plan: Plan, months: number): number | null {
  const monthly = info?.prices[plan];
  const off = info?.terms[String(months)];
  if (!monthly || off === undefined) return null;
  return Math.round((monthly * months * (100 - off)) / 100);
}

export const rupees = (n: number) => `Rs ${n.toLocaleString('en-PK')}`;

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

/** Null when payments.sql has not been run yet, so the app simply hides paying. */
export async function billingInfo(): Promise<BillingInfo | null> {
  const r = await supabase().rpc('billing_info');
  if (r.error) return null;
  return r.data as BillingInfo;
}

export async function myPayments(chamberId: string): Promise<{ paidUntil: string | null; payments: Payment[] }> {
  const r = await supabase().rpc('my_payments', { p_chamber: chamberId });
  if (r.error || !r.data) return { paidUntil: null, payments: [] };
  return r.data as { paidUntil: string | null; payments: Payment[] };
}

export async function submitPayment(chamberId: string, plan: Plan, months: number, method: PayMethod, reference: string): Promise<number> {
  return Number(check(await supabase().rpc('submit_payment', { p_chamber: chamberId, p_plan: plan, p_months: months, p_method: method, p_reference: reference })));
}

export async function adminPayments(status: PaymentStatus | 'all' = 'pending'): Promise<AdminPayment[]> {
  return (check(await supabase().rpc('admin_payments', { p_status: status })) as AdminPayment[] | null) ?? [];
}

export async function adminDecidePayment(id: number, approve: boolean, note = ''): Promise<void> {
  check(await supabase().rpc('admin_decide_payment', { p_id: id, p_approve: approve, p_note: note }));
}

export async function adminSetBilling(info: BillingInfo): Promise<void> {
  check(await supabase().rpc('admin_set_billing', { p_prices: info.prices, p_pay_to: info.payTo, p_terms: info.terms }));
}
