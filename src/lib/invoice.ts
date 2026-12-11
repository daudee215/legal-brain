/**
 * Invoices for a client: the outstanding professional fee on chosen cases, optional billed hours from the work
 * log, and the client's unreimbursed expenses. Where the chamber is registered for sales tax on services, the tax
 * is charged on fees and hours only; expenses are passed on at cost.
 */
import type { Case, Expense, FeeLedger } from '../types';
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
  total: number;
}

const round = (n: number) => Math.round(n);

/** Tax rounded to whole rupees, on the taxable part only. A rate outside 0 to 30 percent counts as no tax. */
export function invoiceTotals(lines: Pick<InvoiceLine, 'amount' | 'taxable'>[], taxRate = 0): InvoiceTotals {
  const rate = taxRate > 0 && taxRate <= 30 ? taxRate : 0;
  const taxable = lines.filter((l) => l.taxable).reduce((a, l) => a + l.amount, 0);
  const untaxed = lines.filter((l) => !l.taxable).reduce((a, l) => a + l.amount, 0);
  const tax = round((taxable * rate) / 100);
  return { taxable, untaxed, tax, total: taxable + untaxed + tax };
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
      const paid = (f.payments ?? []).reduce((n, p) => n + Math.max(0, p.amount || 0), 0);
      const due = Math.max(0, f.agreed - paid);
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
