/**
 * Invoices for a client: the outstanding professional fee on chosen cases, optional billed hours from the work
 * log, and the client's unreimbursed expenses. Where the chamber is registered for sales tax on services, the tax
 * is charged on fees and hours only; expenses are passed on at cost.
 */
import type { Case, Expense, FeeLedger, FeePayment } from '../types';
import { totalMinutes } from './workLog';

export interface InvoiceLine {
  kind: 'fee' | 'hours' | 'expense';
  caseTitle: string;
  caseNo: string;
  /** For hours: minutes billed; for an expense: what it was and when. */
  detail?: string;
  minutes?: number;
  amount: number;
  taxable: boolean;
}

export interface InvoiceTotals {
  taxable: number;
  untaxed: number;
  tax: number;
  /** Money already received that this invoice takes off. */
  less: number;
  total: number;
}

const round = (n: number) => Math.round(n);

const paidOn = (f: Pick<FeeLedger, 'payments'>) => (f.payments ?? []).reduce((n, p) => n + Math.max(0, p.amount || 0), 0);

/**
 * Tax rounded to whole rupees, on the taxable part only. A rate outside 0 to 30 percent counts as no tax.
 * `received` (money already paid) comes off after tax, never below zero.
 */
export function invoiceTotals(lines: Pick<InvoiceLine, 'amount' | 'taxable'>[], taxRate = 0, received = 0): InvoiceTotals {
  const rate = taxRate > 0 && taxRate <= 30 ? taxRate : 0;
  const taxable = lines.filter((l) => l.taxable).reduce((a, l) => a + l.amount, 0);
  const untaxed = lines.filter((l) => !l.taxable).reduce((a, l) => a + l.amount, 0);
  const tax = round((taxable * rate) / 100);
  const full = taxable + untaxed + tax;
  const less = Math.min(full, Math.max(0, received));
  return { taxable, untaxed, tax, less, total: full - less };
}

export interface InvoiceChoice {
  caseIds: string[];
  expenses: boolean;
  /** Rupees per hour for logged work; 0 or missing bills no hours. */
  hourlyRate?: number;
  /** Bill work logged on or after this day key (e.g. since the last invoice). */
  hoursFrom?: string;
}

/** The lines an invoice would carry for the chosen cases. */
export function invoiceLines(
  data: { cases: Pick<Case, 'id' | 'title' | 'caseNo' | 'work'>[]; fees: Pick<FeeLedger, 'caseId' | 'agreed' | 'payments'>[]; expenses: Expense[] },
  choice: InvoiceChoice,
): InvoiceLine[] {
  const out: InvoiceLine[] = [];
  for (const id of choice.caseIds) {
    const c = data.cases.find((x) => x.id === id);
    if (!c) continue;
    const f = data.fees.find((x) => x.caseId === id);
    if (f && f.agreed > 0) {
      const due = Math.max(0, f.agreed - paidOn(f));
      if (due > 0) out.push({ kind: 'fee', caseTitle: c.title, caseNo: c.caseNo, amount: due, taxable: true });
    }
    if (choice.hourlyRate && choice.hourlyRate > 0) {
      const work = (c.work ?? []).filter((w) => !choice.hoursFrom || w.date >= choice.hoursFrom);
      const minutes = totalMinutes(work);
      if (minutes > 0) out.push({ kind: 'hours', caseTitle: c.title, caseNo: c.caseNo, minutes, amount: round((minutes / 60) * choice.hourlyRate), taxable: true });
    }
    if (choice.expenses) {
      for (const e of data.expenses.filter((x) => x.caseId === id && !x.reimbursed && x.amount > 0).sort((a, b) => (a.date < b.date ? -1 : 1))) {
        out.push({ kind: 'expense', caseTitle: c.title, caseNo: c.caseNo, detail: `${e.kind}${e.note ? `: ${e.note}` : ''}|${e.date}`, amount: e.amount, taxable: false });
      }
    }
  }
  return out;
}

/** "INV-2027-007": the chamber's running invoice number for the year. */
export const invoiceNo = (n: number, year: number) => `INV-${year}-${String(Math.max(1, Math.floor(n))).padStart(3, '0')}`;

/** The number in "INV-2027-007" when it belongs to this year's series, or null for a number of the chamber's own. */
export function seriesNumber(no: string, year: number): number | null {
  const m = /^INV-(\d{4})-(\d+)$/i.exec(no.trim());
  return m && Number(m[1]) === year && Number(m[2]) > 0 ? Number(m[2]) : null;
}

/**
 * Money received on these cases that no agreed fee accounts for: a retainer, or a client billed by the hour.
 * Invoices are not kept, so the app cannot know whether an earlier one already took it off; the lawyer decides.
 */
export const unsetPayments = (fees: Pick<FeeLedger, 'caseId' | 'agreed' | 'payments'>[], caseIds: string[]): number =>
  fees.filter((f) => caseIds.includes(f.caseId)).reduce((n, f) => n + Math.max(0, paidOn(f) - Math.max(0, f.agreed)), 0);

/** One client's cases and payments for the fee statement: every case with an agreed fee or any payment. */
export function statementRows(
  data: { cases: Pick<Case, 'id' | 'clientId' | 'title' | 'caseNo'>[]; fees: Pick<FeeLedger, 'caseId' | 'agreed' | 'payments'>[] },
  clientId: string,
): {
  cases: { title: string; caseNo: string; agreed: number; received: number; outstanding: number }[];
  payments: (FeePayment & { caseTitle: string })[];
} {
  const ledgers = data.cases
    .filter((c) => c.clientId === clientId)
    .flatMap((c) => data.fees.filter((f) => f.caseId === c.id && (f.agreed > 0 || (f.payments ?? []).length > 0)).map((f) => ({ c, f })));
  return {
    cases: ledgers.map(({ c, f }) => {
      const received = paidOn(f);
      return { title: c.title, caseNo: c.caseNo, agreed: f.agreed, received, outstanding: Math.max(0, f.agreed - received) };
    }),
    payments: ledgers.flatMap(({ c, f }) => (f.payments ?? []).map((p) => ({ ...p, caseTitle: c.title }))),
  };
}
