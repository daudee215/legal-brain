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
/** 'refunded': an approval that was undone (supabase/stage1-2026-12.sql). */
export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'refunded';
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
  /** This and `currentPlan` are null when the chamber has been deleted (`chamberGone`). */
  chamberId: string | null;
  chamber: string;
  currentPlan: Plan | null;
  paidUntil: string | null;
  payer: string;
  email: string;
  /** The chamber that referred this one, when approving may give it free days (supabase/referrals.sql). */
  referrer?: string | null;
  /** That chamber's seniors' emails, so one person on both sides stands out. */
  referrerEmails?: string | null;
  /** Free days approving this payment would give the referrer (0 when it has not paid or its yearly limit is used). */
  referralDays?: number | null;
  /** This and the two below are sent only by a server with supabase/stage1-2026-12.sql, which can undo an approval. */
  refundedAt?: string | null;
  chamberGone?: boolean;
  /** Earlier payments with the same transaction ID, on a waiting payment. */
  usedBefore?: { id: number; chamber: string; reference: string; status: PaymentStatus; createdAt: string }[];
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

/** The server has no such function: payments.sql has not been run. Any other error means "could not ask", never "not set up". */
const notSetUp = (e: unknown) => (e as { code?: string } | null)?.code === 'PGRST202';

/** Null when payments.sql has not been run yet, so the app simply hides paying. Throws when the server could not be asked. */
export async function billingInfo(): Promise<BillingInfo | null> {
  const r = await supabase().rpc('billing_info');
  if (notSetUp(r.error)) return null;
  return check(r) as BillingInfo;
}

/** What this chamber has paid. Throws when the server could not be asked. */
export async function myPayments(chamberId: string): Promise<{ paidUntil: string | null; payments: Payment[] }> {
  const r = await supabase().rpc('my_payments', { p_chamber: chamberId });
  if (notSetUp(r.error)) return { paidUntil: null, payments: [] };
  return (check(r) as { paidUntil: string | null; payments: Payment[] } | null) ?? { paidUntil: null, payments: [] };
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

/** `referrerDaysTaken`: free days taken back from the chamber that referred this one. */
export type UndonePayment = { paidUntil: string | null; plan: Plan | null; planBefore: Plan | null; referrerDaysTaken?: number };

/** Undo an approval: takes back the time it added and the plan it switched on. */
export async function adminUndoPayment(id: number, note = ''): Promise<UndonePayment> {
  return check(await supabase().rpc('admin_refund_payment', { p_id: id, p_note: note })) as UndonePayment;
}

/** The paid-until date an approval gives, as the server works it out: from today or the end of what is paid, plus the months. */
export function paidUntilAfter(paidUntil: string | null, months: number, now = new Date()): string {
  const d = new Date(Math.max(paidUntil ? Date.parse(paidUntil) : 0, now.getTime()));
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months + 1, 0); // the last day of that month
  if (day < d.getUTCDate()) d.setUTCDate(day);
  return d.toISOString();
}

export async function adminSetBilling(info: BillingInfo): Promise<void> {
  check(await supabase().rpc('admin_set_billing', { p_prices: info.prices, p_pay_to: info.payTo, p_terms: info.terms }));
}
