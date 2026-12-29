import { PDFPage } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { invoiceLines, invoiceNo, invoiceTotals, seriesNumber, unsetPayments } from '../../src/lib/invoice';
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

afterEach(() => vi.restoreAllMocks());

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
    expect(invoiceTotals([{ amount: 66000, taxable: true }, { amount: 1500, taxable: false }], 16)).toEqual({ taxable: 66000, untaxed: 1500, tax: 10560, less: 0, total: 78060 });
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
  it('know money received that no agreed fee accounts for, on the chosen cases only', () => {
    const cash = (amount: number) => ({ date: '2027-01-01', amount, mode: 'Cash' as const });
    const fees = [
      { caseId: 'c1', agreed: 0, payments: [cash(50000)] }, // billed by the hour
      { caseId: 'c2', agreed: 50000, payments: [cash(40000), cash(15000)] }, // 5,000 more than the fee
      { caseId: 'c3', agreed: 90000, payments: [cash(10000)] },
      { caseId: 'c4', agreed: 0, payments: [cash(700)] },
    ];
    expect(unsetPayments(fees, ['c1', 'c2', 'c3'])).toBe(55000);
    expect(unsetPayments(fees, ['c3'])).toBe(0);
  });
  it('take an amount already received off after tax, never below zero', () => {
    const lines = [{ amount: 100000, taxable: true }];
    expect(invoiceTotals(lines, 16, 50000)).toEqual({ taxable: 100000, untaxed: 0, tax: 16000, less: 50000, total: 66000 });
    expect(invoiceTotals(lines, 0, 250000)).toMatchObject({ less: 100000, total: 0 });
    expect(invoiceTotals(lines, 0)).toMatchObject({ less: 0, total: 100000 });
  });
  it('print the amount already received and what is left to pay', async () => {
    const spy = vi.spyOn(PDFPage.prototype, 'drawText');
    await invoicePdf({ chamberName: 'K', clientName: 'Ali Raza', invoiceNo: 'INV-2027-001', date: '2027-01-10', lines: [{ kind: 'hours', caseTitle: 'A v B', caseNo: '1', minutes: 1200, amount: 100000, taxable: true }], less: 50000 });
    const drawn = spy.mock.calls.map((c) => String(c[0]));
    expect(drawn).toContain('Less: already received');
    expect(drawn[drawn.indexOf('Amount due') + 1]).toBe('Rs 50,000');
    expect(drawn).toContain('Rupees Fifty Thousand Only');
  });
  it('know which number of this year\'s series an invoice carries', () => {
    expect(seriesNumber(' inv-2027-042 ', 2027)).toBe(42);
    expect(seriesNumber('INV-2027-1204', 2027)).toBe(1204);
    expect(['INV-2026-042', '42/2027', 'INV-2027-', 'INV-2027-000', 'INV-2027-7A'].map((n) => seriesNumber(n, 2027))).toEqual([null, null, null, null, null]);
  });
});
