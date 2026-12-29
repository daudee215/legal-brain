import { PDFDocument, PDFPage, StandardFonts } from 'pdf-lib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moreTemplates } from '../../src/data/templates';
import { amountInWords, caseStatusPdf, draftPdf, feeReceiptPdf, lostInPdf, pdfSafe, wrapText } from '../../src/lib/pdfDocs';
import { fillTemplate } from '../../src/lib/templates';

afterEach(() => vi.restoreAllMocks());

describe('amountInWords', () => {
  it('writes rupees in the Pakistani lakh/crore system', () => {
    expect(amountInWords(0)).toBe('Rupees Zero Only');
    expect(amountInWords(25000)).toBe('Rupees Twenty-Five Thousand Only');
    expect(amountInWords(150000)).toBe('Rupees One Lakh Fifty Thousand Only');
    expect(amountInWords(12345678)).toBe('Rupees One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight Only');
    expect(amountInWords(101)).toBe('Rupees One Hundred One Only');
  });
});

describe('text helpers', () => {
  it('replaces characters the standard fonts cannot encode', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    expect(pdfSafe('Rs 5,000 — paid “cash” ’26', font)).toBe('Rs 5,000 — paid “cash” ’26');
    expect(pdfSafe('Name: عروج', font)).toBe('Name: ????');
  });
  it('prints look-alikes for common pasted characters instead of "?"', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const safe = (t: string) => pdfSafe(t, font);
    expect(safe('well\u2011settled law under section\u202F497, s. 489\u2010F; 5 \u2212 2')).toBe('well-settled law under section 497, s. 489-F; 5 - 2');
    expect(safe('Call \u202A+92 300 1234567\u202C, zero\u200Bwidth, soft\u00ADhyphen, \uFEFFmark')).toBe('Call +92 300 1234567, zerowidth, softhyphen, mark');
    expect(safe('Cheque of \u20A8 500,000 and \u20B95,000 in \u20A8')).toBe('Cheque of Rs 500,000 and Rs 5,000 in Rs');
    expect(safe('Sh\u0101hdat, re\u0301sume\u0301')).toBe('Shahdat, r\u00E9sum\u00E9');
    // A sign whose meaning would change stays "?".
    expect(safe('a \u2260 b, 10\u2074')).toBe('a ? b, 10?');
  });
  it('names the characters of a draft that its PDF cannot show', async () => {
    expect(await lostInPdf('Done \u2713 and \u2713, a \u2265 b, 489\u2011F?\nعروج \u2605')).toEqual(['\u2713', '\u2265']);
    expect(await lostInPdf('Nothing odd here?')).toEqual([]);
  });
  it('wraps long text to the width', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const lines = wrapText('word '.repeat(100), font, 12, 200);
    expect(lines.length).toBeGreaterThan(5);
    for (const l of lines) expect(font.widthOfTextAtSize(l, 12)).toBeLessThanOrEqual(200);
    expect(wrapText('a\n\nb', font, 12, 200)).toEqual(['a', '', 'b']);
  });
});

describe('generated PDFs', () => {
  it('fee receipt', async () => {
    const bytes = await feeReceiptPdf({
      receiptNo: 'R-k1-1',
      chamberName: 'Arooj & Associates',
      clientName: 'Muhammad Usman',
      caseTitle: 'Muhammad Usman v. The State',
      caseNo: 'Crl. Misc. 4521-B/2026',
      amount: 25000,
      mode: 'Cash',
      date: '2026-11-23',
      note: 'Bail hearing fee',
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });
  it('case status sheet', async () => {
    const bytes = await caseStatusPdf({
      chamberName: 'Arooj & Associates',
      clientName: 'Zahid Traders',
      caseTitle: 'Zahid Traders v. Federation of Pakistan',
      caseNo: 'W.P. 30112/2026',
      court: 'Lahore High Court',
      judge: 'Hon. Judge',
      stage: 'Arguments',
      status: 'pending',
      nextHearing: '2026-11-25T09:00:00+05:00',
      hearings: Array.from({ length: 40 }, (_, i) => ({ date: '2026-10-01', proceedings: `Adjourned on request ${i}. `.repeat(4) })),
      fee: { agreed: 100000, received: 40000, outstanding: 60000 },
      date: '2026-11-23',
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
  });
  it('draft export', async () => {
    const bytes = await draftPdf('Bail petition', 'IN THE COURT\n\n' + 'Lorem ipsum dolor sit amet. '.repeat(400));
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
  });

  /** Every line of a draft as drawn: its text, its font and whether it starts at the left margin. */
  async function drawnLines(text: string) {
    const spy = vi.spyOn(PDFPage.prototype, 'drawText');
    await draftPdf('Draft', text);
    const out = spy.mock.calls.map((c) => ({ text: String(c[0]), bold: /Bold/.test(c[1]!.font!.name), left: c[1]!.x === 108 })).filter((l) => !l.text.startsWith('Page '));
    spy.mockRestore();
    return out;
  }
  it('never prints the last words of an ordinary paragraph as a heading', async () => {
    const lines = await drawnLines('FIR No. 512/2026 dated 01-11-2026, Police Station Model Town, Lahore. Offence u/s 489-F PPC');
    expect(lines.map((l) => l.text)).toEqual(['FIR No. 512/2026 dated 01-11-2026, Police Station Model Town, Lahore. Offence u/s', '489-F PPC']);
    for (const l of lines) expect(l).toMatchObject({ bold: false, left: true });
  });
  it('prints a whole heading bold and centred, however long and with names filled in', async () => {
    for (const h of [
      'PRAYER',
      'PETITION UNDER SECTION 498 Cr.P.C. FOR GRANT OF PRE-ARREST BAIL',
      'PETITION UNDER ARTICLE 204 OF THE CONSTITUTION OF THE ISLAMIC REPUBLIC OF PAKISTAN, 1973 FOR INITIATING CONTEMPT PROCEEDINGS FOR DISOBEDIENCE OF THE ORDER DATED 1-2-2026',
      'APPEAL UNDER SECTION 417(2A) Cr.P.C. AGAINST THE ORDER OF ACQUITTAL DATED 12-3-2026 PASSED BY Judicial Magistrate, Lahore',
    ]) {
      const lines = await drawnLines(h);
      expect(lines.map((l) => l.text).join(' ')).toBe(h);
      for (const l of lines) expect(l).toMatchObject({ bold: true, left: false });
    }
    for (const p of ['Subject: LEGAL NOTICE', 'S/o ALI RAZA, R/o LAHORE', 'That the FIR is false.']) expect((await drawnLines(p))[0]).toMatchObject({ bold: false, left: true });
  });
  it('prints every line of every built-in template in one style per paragraph', async () => {
    const values = { fir_no: '512/2026 dated 01-11-2026', police_station: 'Model Town, Lahore', offence: '489-F PPC' };
    for (const t of moreTemplates) {
      for (const para of fillTemplate(t.body, t.fields, values).split('\n').filter((p) => p.trim())) {
        const lines = await drawnLines(para);
        expect(new Set(lines.map((l) => l.bold)).size, para).toBe(1);
      }
    }
  });
});
