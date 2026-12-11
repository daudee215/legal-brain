import { describe, expect, it } from 'vitest';
import { invoiceLines, invoiceNo, invoiceTotals } from '../../src/lib/invoice';
import { invoicePdf } from '../../src/lib/pdfDocs';

const data = {
  cases: [
    { id: 'c1', title: 'A v B', caseNo: '1/2027', work: [{ id: 'w1', date: '2027-01-02', minutes: 90, note: '', by: 'u' }, { id: 'w2', date: '2026-12-01', minutes: 60, note: '', by: 'u' }] },
    { id: 'c2', title: 'C v D', caseNo: '2/2027' },
  ],
  fees: [
    { caseId: 'c1', agreed: 100000, payments: [{ date: '2027-01-01', amount: 40000, mode: 'Cash' as const }] },
    { caseId: 'c2', agreed: 50000, payments: [{ date: '2027-01-01', amount: 50000, mode: 'Cash' as const }] },
  ],
  expenses: [
    { id: 'e1', caseId: 'c1', date: '2027-01-03', amount: 1500, kind: 'Court fee' as const, reimbursed: false },
    { id: 'e2', caseId: 'c1', date: '2027-01-04', amount: 700, kind: 'Travel' as const, reimbursed: true },
  ],
};

describe('invoices', () => {
  it('bill the fee still due, chosen hours and unreimbursed expenses', () => {
    const lines = invoiceLines(data, { caseIds: ['c1', 'c2'], expenses: true, hourlyRate: 4000, hoursFrom: '2027-01-01' });
    expect(lines.map((l) => [l.kind, l.amount, l.taxable])).toEqual([
      ['fee', 60000, true],
      ['hours', 6000, true],
      ['expense', 1500, false],
    ]);
  });
  it('charge tax on fees and hours only, in whole rupees', () => {
    expect(invoiceTotals([{ amount: 66000, taxable: true }, { amount: 1500, taxable: false }], 16)).toEqual({ taxable: 66000, untaxed: 1500, tax: 10560, total: 78060 });
    expect(invoiceTotals([{ amount: 999, taxable: true }], 15).tax).toBe(150);
    expect(invoiceTotals([{ amount: 1000, taxable: true }], 99).tax).toBe(0);
  });
  it('number invoices per year', () => {
    expect(invoiceNo(7, 2027)).toBe('INV-2027-007');
  });
  it('builds the PDF in English, Urdu and both', async () => {
    const lines = invoiceLines(data, { caseIds: ['c1'], expenses: true, hourlyRate: 4000 });
    for (const lang of ['en', 'ur', 'both'] as const) {
      const bytes = await invoicePdf({
        chamberName: 'Khan & Associates',
        clientName: 'Ali Raza',
        invoiceNo: 'INV-2027-001',
        date: '2027-01-10',
        dueDate: '2027-01-25',
        lines,
        taxRate: 16,
        taxName: 'Punjab Sales Tax on Services',
        ntn: '1234567-8',
        payTo: 'Meezan Bank, A/C 0101-0101010101',
        lang,
      });
      expect(bytes.length).toBeGreaterThan(1000);
    }
  });
});
