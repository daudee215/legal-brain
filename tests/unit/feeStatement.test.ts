import { PDFDocument, PDFPage } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { statementRows } from '../../src/lib/invoice';
import { caseStatusPdf, feeStatementPdf, type FeeStatementInput } from '../../src/lib/pdfDocs';
import { hasArabic, type ArabicRenderer } from '../../src/lib/pdfUrdu';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
function fakeRenderer() {
  const calls: string[] = [];
  const renderer: ArabicRenderer = async (text, o) => {
    calls.push(text);
    return { png: PNG, widthPt: Math.min(o.maxWidthPt, text.length * o.sizePt * 0.45), heightPt: o.sizePt * 2 };
  };
  return { renderer, calls };
}
afterEach(() => vi.restoreAllMocks());

const input: FeeStatementInput = {
  chamberName: 'Arooj & Associates',
  clientName: 'Muhammad Usman',
  date: '2026-12-11',
  cases: [
    { title: 'Usman v. The State', caseNo: 'Crl. Misc. 12/2026', agreed: 100000, received: 30000, outstanding: 70000 },
    { title: 'Usman v. Bank', caseNo: 'C.S. 4/2025', agreed: 50000, received: 50000, outstanding: 0 },
  ],
  payments: [
    { date: '2026-02-01', caseTitle: 'Usman v. Bank', mode: 'Cash', amount: 50000 },
    { date: '2026-01-15', caseTitle: 'Usman v. The State', mode: 'Bank transfer', amount: 30000, note: 'first instalment' },
  ],
};

describe('client fee statement', () => {
  it('lists every case, every payment and the totals (English)', async () => {
    const spy = vi.spyOn(PDFPage.prototype, 'drawText');
    const bytes = await feeStatementPdf(input);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
    const drawn = spy.mock.calls.map((c) => String(c[0])).join('\n');
    expect(drawn).toContain('FEE STATEMENT');
    expect(drawn).toContain('Usman v. The State');
    expect(drawn).toContain('Rs 150,000'); // total agreed
    expect(drawn).toContain('Rs 70,000'); // total outstanding
    expect(drawn).toMatch(/Bank transfer\s+·\s+Rs 30,000\s+\(first instalment\)/);
  });
  it('in Urdu, sends every Urdu string to the renderer and never draws Urdu as text', async () => {
    const spy = vi.spyOn(PDFPage.prototype, 'drawText');
    const r = fakeRenderer();
    await feeStatementPdf({ ...input, lang: 'ur' }, { renderer: r.renderer });
    expect(r.calls).toEqual(expect.arrayContaining(['فیس کا گوشوارہ']));
    for (const t of spy.mock.calls.map((c) => String(c[0]))) expect(hasArabic(t)).toBe(false);
  });
  it('still builds with no payments, across pages for many cases', async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ title: `Case ${i}`, caseNo: `${i}`, agreed: 1000, received: 0, outstanding: 1000 }));
    const bytes = await feeStatementPdf({ ...input, cases: many, payments: [] });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
  });
  it('lists the payments of a case that has no agreed fee, which it prints as not fixed', async () => {
    const paid = { date: '2026-03-01', amount: 25000, mode: 'Cash' as const, note: 'Retainer' };
    const rows = statementRows(
      {
        cases: [
          { id: 'k1', clientId: 'u', title: 'Usman v. Bank', caseNo: 'C.S. 4/2025' },
          { id: 'k2', clientId: 'u', title: 'Usman v. WAPDA', caseNo: 'W.P. 9/2026' },
          { id: 'k3', clientId: 'other', title: 'Someone else', caseNo: '1' },
          { id: 'k4', clientId: 'u', title: 'No fee yet', caseNo: '2' },
        ],
        fees: [
          { caseId: 'k1', agreed: 0, payments: [paid] },
          { caseId: 'k2', agreed: 100000, payments: [{ ...paid, amount: 40000 }] },
          { caseId: 'k3', agreed: 0, payments: [paid] },
          { caseId: 'k4', agreed: 0, payments: [] },
        ],
      },
      'u',
    );
    expect(rows.cases).toEqual([
      { title: 'Usman v. Bank', caseNo: 'C.S. 4/2025', agreed: 0, received: 25000, outstanding: 0 },
      { title: 'Usman v. WAPDA', caseNo: 'W.P. 9/2026', agreed: 100000, received: 40000, outstanding: 60000 },
    ]);
    expect(rows.payments.map((p) => [p.caseTitle, p.amount])).toEqual([['Usman v. Bank', 25000], ['Usman v. WAPDA', 40000]]);

    const spy = vi.spyOn(PDFPage.prototype, 'drawText');
    await feeStatementPdf({ ...input, cases: rows.cases.slice(0, 1), payments: rows.payments.slice(0, 1) });
    const drawn = spy.mock.calls.map((c) => String(c[0]));
    expect(drawn).not.toContain('No payments recorded yet.');
    expect(drawn.filter((t) => t === 'Not fixed')).toHaveLength(2); // the case and the total
    expect(drawn.filter((t) => t === 'Rs 25,000')).toHaveLength(2);
    spy.mockClear();
    await caseStatusPdf({ chamberName: 'K', clientName: 'A', caseTitle: 'A v B', caseNo: '1', court: 'LHC', judge: 'J', stage: 'Arguments', status: 'pending', nextHearing: '2026-12-01', hearings: [], fee: { agreed: 0, received: 25000, outstanding: 0 }, date: '2026-11-24' });
    expect(spy.mock.calls.map((c) => String(c[0]))).toContain('Not fixed');
  });
});
