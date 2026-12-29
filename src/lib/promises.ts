/**
 * "Promised payments": a client says they will pay Rs X by a date. Pure helpers only; the store
 * writes live in promisesStore.ts. Dates are day keys ('2026-12-05').
 */
import type { FeeLedger, FeePayment, FeePromise, MsgLang } from '../types';
import { formatPk, formatPkIn, isRealDate } from './dates';

type WithPromises = Pick<FeeLedger, 'payments' | 'promises'>;
/**
 * `paidBefore`: payments of that day or later already recorded when the promise was noted. They are not the money promised.
 * Promises saved before this was remembered have none.
 */
type NotedPromise = FeePromise & { paidBefore?: string[] };

export type PromiseStatus = 'kept' | 'overdue' | 'today' | 'upcoming';

const dayOf = (d: string) => d.slice(0, 10);
/** What tells one payment from another; two that are the same in everything are told apart by their order. */
const payKey = (p: FeePayment) => [dayOf(p.date), p.amount, p.mode, p.note ?? ''].join('|');
const byDue = (a: FeePromise, b: FeePromise) => (a.dueOn === b.dueOn ? (a.madeOn === b.madeOn ? (a.id < b.id ? -1 : 1) : a.madeOn < b.madeOn ? -1 : 1) : a.dueOn < b.dueOn ? -1 : 1);

/** A new ledger with the promise added. `id` is supplied by the caller so this stays pure. */
export function addPromise<L extends WithPromises>(ledger: L, p: { id: string; amount: number; dueOn: string; note?: string }, madeOn: string): L {
  if (!(p.amount > 0)) throw new Error('Amount must be more than zero');
  if (p.dueOn.length !== 10 || !isRealDate(p.dueOn)) throw new Error('Choose the date it was promised for');
  const promise: NotedPromise = { id: p.id, amount: p.amount, dueOn: p.dueOn, madeOn };
  if (p.note?.trim()) promise.note = p.note.trim();
  promise.paidBefore = ledger.payments.filter((x) => dayOf(x.date) >= madeOn).map(payKey);
  return { ...ledger, promises: [...(ledger.promises ?? []), promise] };
}

/** Promises not yet kept, earliest due date first. */
export function openPromises(ledger: Pick<FeeLedger, 'promises'>): FeePromise[] {
  return (ledger.promises ?? []).filter((p) => !p.keptOn).sort(byDue);
}

/** Past its date and not kept. */
export function overdue(p: FeePromise, today: string): boolean {
  return !p.keptOn && p.dueOn < today;
}

/** Due exactly today and not kept. */
export function dueToday(p: FeePromise, today: string): boolean {
  return !p.keptOn && p.dueOn === today;
}

export function promiseStatus(p: FeePromise, today: string): PromiseStatus {
  if (p.keptOn) return 'kept';
  if (p.dueOn < today) return 'overdue';
  return p.dueOn === today ? 'today' : 'upcoming';
}

/**
 * How the payments cover the promises: what each promise got, and the date of the last payment used for it. A promise
 * takes payments dated on or after the day it was made, but not those recorded before it. An open promise that does not
 * say which those were takes none of that day's: the payment nearly always came first. Each payment can only be spent
 * once: promises that are already kept claim theirs first, in the order they were kept, then open ones in due-date
 * order, each taking the oldest payments left.
 */
function shareOut(ledger: WithPromises): Map<string, { got: number; last: string }> {
  const pool = ledger.payments
    .map((p, i) => ({ key: payKey(p), date: dayOf(p.date), left: p.amount, i }))
    .sort((a, b) => (a.date === b.date ? a.i - b.i : a.date < b.date ? -1 : 1));
  const spend = (promise: NotedPromise) => {
    const before = [...(promise.paidBefore ?? [])];
    const notThatDay = !promise.paidBefore && !promise.keptOn;
    let need = promise.amount;
    let last = '';
    for (const p of pool) {
      if (need <= 0) break;
      if (p.date < promise.madeOn || (notThatDay && p.date === promise.madeOn)) continue;
      const k = before.indexOf(p.key);
      if (k >= 0) {
        before.splice(k, 1);
        continue;
      }
      if (p.left <= 0) continue;
      const take = Math.min(p.left, need);
      p.left -= take;
      need -= take;
      last = p.date;
    }
    return { got: promise.amount - need, last };
  };
  const promises = [...(ledger.promises ?? [])].sort((a, b) => {
    if (a.keptOn === b.keptOn) return byDue(a, b);
    return !b.keptOn || (a.keptOn && a.keptOn < b.keptOn) ? -1 : 1;
  });
  return new Map(promises.map((p) => [p.id, spend(p)]));
}

/**
 * Promises to mark kept, returned as a new array (the ledger is not changed). A promise is kept when the payments
 * it takes (see shareOut) add up to its amount. Safe to call again and again; a kept promise never un-keeps here
 * (changePayment does that).
 */
export function autoKeep(ledger: WithPromises): FeePromise[] {
  const promises = ledger.promises ?? [];
  if (promises.length === 0) return promises;
  const share = shareOut(ledger);
  const done = promises.filter((p) => !p.keptOn && share.get(p.id)!.got >= p.amount);
  if (done.length === 0) return promises;
  return promises.map((p) => (done.includes(p) ? { ...p, keptOn: share.get(p.id)!.last } : p));
}

/** What is still to come on each open promise, by its id: its amount less the payments that count towards it. */
export function promiseLeft(ledger: WithPromises): Map<string, number> {
  const share = shareOut(ledger);
  return new Map(openPromises(ledger).map((p) => [p.id, p.amount - share.get(p.id)!.got]));
}

/**
 * A new ledger with payment `index` corrected to `next`, or removed when `next` is left out. A promise it had kept is
 * open again when the money left no longer covers it; the others stay as they are.
 */
export function changePayment<L extends WithPromises>(ledger: L, index: number, next?: FeePayment): L {
  const payments = ledger.payments.flatMap((p, i) => (i !== index ? [p] : next ? [next] : []));
  if (!ledger.promises?.length) return { ...ledger, payments };
  const old = payKey(ledger.payments[index]);
  const sameEarlier = ledger.payments.slice(0, index).filter((p) => payKey(p) === old).length;
  const promises = ledger.promises.map((p: NotedPromise) => {
    // Recorded before the promise: it still was, whatever it now says.
    if ((p.paidBefore ?? []).filter((k) => k === old).length <= sameEarlier) return p;
    const paidBefore = [...p.paidBefore!];
    paidBefore.splice(paidBefore.indexOf(old), 1, ...(next ? [payKey(next)] : []));
    return { ...p, paidBefore };
  });
  const was = shareOut(ledger);
  const now = shareOut({ payments, promises });
  const open = promises.map((p) => {
    if (!p.keptOn || was.get(p.id)!.got < p.amount || now.get(p.id)!.got >= p.amount) return p;
    const again = { ...p };
    delete again.keptOn;
    return again;
  });
  return { ...ledger, payments, promises: autoKeep({ payments, promises: open }) };
}

export interface PromiseMsg {
  clientName?: string;
  caseTitle: string;
  caseNo?: string;
  amount: number;
  /** What is still to come when part of it has been paid. */
  left?: number;
  dueOn: string;
  chamberName?: string;
}

const rs = (n: number) => n.toLocaleString('en-PK');

/** A polite WhatsApp reminder. `both` (default) is English, a blank line, then Urdu. */
export function promiseReminderText(m: PromiseMsg, lang: MsgLang = 'both'): string {
  const first = m.clientName?.trim().split(/\s+/)[0];
  const name = m.clientName?.trim();
  const ref = `${m.caseTitle}${m.caseNo ? ` (${m.caseNo})` : ''}`;
  const from = m.chamberName?.trim();
  const left = m.left ?? m.amount;
  const part = left < m.amount;
  const en = [
    `Assalam-o-Alaikum${first ? ` ${first}` : ''},`,
    `A gentle reminder${from ? ` from ${from}` : ''}: a payment of Rs ${rs(m.amount)} towards your case ${ref} was promised for ${formatPk(m.dueOn)}.${part ? ` Rs ${rs(m.amount - left)} has been received, so Rs ${rs(left)} is left.` : ''}`,
    'Kindly arrange it at your earliest convenience and let us know once it is sent. Thank you for your cooperation.',
  ].join('\n');
  const ur = [
    `السلام علیکم${name ? ` محترم ${name}` : ''}،`,
    `${from ? `${from} کی طرف سے ` : ''}مہربانی کر کے یاد دہانی: آپ کے کیس ${ref} کی فیس کی مد میں ${rs(m.amount)} روپے ${formatPkIn(m.dueOn, 'ur')} تک ادا کرنے کا وعدہ ہوا تھا۔${part ? ` ${rs(m.amount - left)} روپے مل چکے ہیں، ${rs(left)} روپے باقی ہیں۔` : ''}`,
    'براہِ کرم جلد ادائیگی کر کے ہمیں اطلاع دے دیجیے۔ آپ کے تعاون کا شکریہ۔',
  ].join('\n');
  return lang === 'en' ? en : lang === 'ur' ? ur : `${en}\n\n${ur}`;
}
