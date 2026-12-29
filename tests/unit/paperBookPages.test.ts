// @vitest-environment node
/** The finished paper book, read back with pdf.js the way a reader sees it. */
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { degrees, PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { annexureLetters, buildPaperBook, indexRowHeights, planPaperBook, repeatedMarks, type PaperBookItem } from '../../src/lib/paperBook';
import { hasArabic, type ArabicRenderer } from '../../src/lib/pdfUrdu';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

interface Seen {
  text: string;
  /** From the bottom left corner of the page as it is shown. */
  x: number;
  y: number;
  /** Reads left to right, the right way up. */
  upright: boolean;
}
/** The text on each page with its place on the visible page, and that page's visible size. */
async function read(bytes: Uint8Array): Promise<{ width: number; height: number; items: Seen[] }[]> {
  const task = getDocument({ data: bytes.slice(), verbosity: 0 });
  const doc = await task.promise;
  const out = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const v = page.getViewport({ scale: 1 });
    const items: Seen[] = [];
    for (const it of (await page.getTextContent()).items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const [x, y] = v.convertToViewportPoint(it.transform[4], it.transform[5]);
      const [x2, y2] = v.convertToViewportPoint(it.transform[4] + it.transform[0], it.transform[5] + it.transform[1]);
      items.push({ text: it.str, x, y: v.height - y, upright: x2 > x && Math.abs(y2 - y) < 0.01 });
    }
    out.push({ width: v.width, height: v.height, items });
  }
  await task.destroy();
  return out;
}

async function pdf(change?: (page: ReturnType<PDFDocument['addPage']>) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  page.drawText('CERTIFIED COPY', { x: 200, y: 400, size: 14, font: await doc.embedFont(StandardFonts.Helvetica) });
  change?.(page);
  return doc.save();
}
const HEAD = { caseTitle: 'Zahid Traders v. Federation of Pakistan', caseNo: 'W.P. 30112/2026', court: 'Lahore High Court' };
const book = (items: PaperBookItem[], head: Partial<Parameters<typeof buildPaperBook>[0]> = {}, renderer?: ArabicRenderer) => buildPaperBook({ ...HEAD, ...head, items }, { renderer });

describe('page numbers and annexure stamps', () => {
  it.each<[string, (p: ReturnType<PDFDocument['addPage']>) => void, number, number]>([
    ['a plain page', () => {}, 595, 842],
    ['a page turned 90 degrees', (p) => p.setRotation(degrees(90)), 842, 595],
    ['a page turned 180 degrees', (p) => p.setRotation(degrees(180)), 595, 842],
    ['a page turned 270 degrees', (p) => p.setRotation(degrees(270)), 842, 595],
    ['a cropped page', (p) => p.setCropBox(40, 60, 500, 700), 500, 700],
    ['a cropped and turned page', (p) => (p.setCropBox(40, 60, 500, 700), p.setRotation(degrees(90))), 700, 500],
    ['a page whose corner is not at 0,0', (p) => p.setMediaBox(-100, 50, 595, 842), 595, 842],
    ['a page with a crop larger than itself', (p) => p.setCropBox(-50, -50, 900, 1200), 595, 842],
    ['a page cropped past two of its edges', (p) => p.setCropBox(100, 100, 900, 1200), 495, 742],
    ['a page whose size is given from the top right corner', (p) => p.node.set(PDFName.of('MediaBox'), p.doc.context.obj([595, 842, 0, 0])), 595, 842],
  ])('are where the reader looks for them on %s', async (_name, change, width, height) => {
    const pages = await read(await book([{ title: 'Order', annexure: 'A', bytes: await pdf(change) }]));
    const page = pages[2];
    expect([page.width, page.height]).toEqual([width, height]);
    const number = page.items.find((i) => i.text === 'Page 3 of 3')!;
    expect(number.upright).toBe(true);
    expect(number.y).toBeCloseTo(18, 0);
    expect(number.x).toBeGreaterThan(width / 2 - 60);
    expect(number.x).toBeLessThan(width / 2);
    const stamp = page.items.find((i) => i.text === 'Annexure-A')!;
    expect(stamp.upright).toBe(true);
    expect(stamp.y).toBeCloseTo(height - 46, 0);
    expect(stamp.x).toBeGreaterThan(width - 160);
    expect(stamp.x).toBeLessThan(width - 60);
  });
});

describe('the index', () => {
  const LONG = 'Certified copy of the order dated 12.11.2026 passed by the learned Additional District Judge, Lahore, in the suit titled Zahid Traders v. Bank of Punjab';
  it('prints a long description in full', async () => {
    const pages = await read(await book([{ title: LONG, annexure: 'A', bytes: await pdf() }, { title: 'Next', annexure: 'B', bytes: await pdf() }]));
    const rows = pages[1].items.filter((i) => i.x >= 99 && i.x < 380 && i.y > 60 && i.y < 700);
    expect(rows.map((r) => r.text.trim()).join(' ')).toBe(`${LONG} Next`);
    for (const r of rows) expect(r.text).not.toContain('…');
    const next = rows.at(-1)!;
    expect(rows.at(-2)!.y - next.y).toBeGreaterThan(14); // the next row starts below the whole description
  });
  it('gives the same page numbers on screen and in the book when long rows need a second index page', async () => {
    const one = await pdf();
    const items = Array.from({ length: 20 }, (_, i) => ({ title: i % 2 ? LONG : `Document ${i}`, annexure: String(i), bytes: one }));
    const plan = planPaperBook(items.map(() => 1), await indexRowHeights(items.map((i) => i.title)));
    expect(plan.indexPages).toBe(2);
    const pages = await read(await book(items));
    expect(pages).toHaveLength(plan.total);
    const index = pages.slice(1, 3).flatMap((p) => p.items);
    expect(index.filter((i) => i.x > 470 && /^\d+$/.test(i.text)).map((i) => Number(i.text))).toEqual(plan.ranges.map((r) => r[0]));
    for (const i of index) expect(i.y).toBeGreaterThanOrEqual(18);
    for (const i of index.filter((x) => !x.text.startsWith('Page '))) expect(i.y).toBeGreaterThan(60);
  });
});

describe('Urdu in the paper book', () => {
  it('is drawn on the title page, in the index and in the stamp, never as question marks', async () => {
    const drawn: string[] = [];
    const renderer: ArabicRenderer = async (text, o) => {
      drawn.push(text);
      return { png: PNG, widthPt: Math.min(o.maxWidthPt, text.length * o.sizePt * 0.45), heightPt: o.sizePt * 2.2, baselinePt: o.sizePt * 1.3 };
    };
    const out = await book(
      [{ title: 'نکاح نامہ', annexure: 'الف', bytes: await pdf() }],
      { caseTitle: 'محمد عثمان بنام سرکار', caseNo: 'مقدمہ نمبر 12', court: 'لاہور ہائی کورٹ', filedBy: 'عروج ایسوسی ایٹس' },
      renderer,
    );
    expect(drawn).toEqual(expect.arrayContaining(['لاہور ہائی کورٹ', 'مقدمہ نمبر 12', 'محمد عثمان', 'سرکار', 'Filed through: عروج ایسوسی ایٹس', 'نکاح نامہ', 'الف', 'Annexure-الف']));
    const text = (await read(out)).flatMap((p) => p.items.map((i) => i.text));
    expect(text).toContain('VERSUS');
    expect(text.filter((t) => t.includes('?') || hasArabic(t))).toEqual([]);
  });
  it('keeps every party of a title with more than one "v."', async () => {
    const text = (await read(await book([{ title: 'x', bytes: await pdf() }], { caseTitle: 'Ali versus Bank v. NAB' })))[0].items.map((i) => i.text);
    expect(text).toEqual(expect.arrayContaining(['Ali', 'VERSUS', 'Bank v. NAB']));
  });
});

describe('annexure letters', () => {
  const marks = (...typed: (string | null)[]) => annexureLetters(typed);
  it('continue from a typed letter and skip any letter already used', () => {
    expect(marks(null, '', '', '')).toEqual(['', 'A', 'B', 'C']);
    expect(marks(null, 'A', '', '')).toEqual(['', 'A', 'B', 'C']);
    expect(marks('B', '', '')).toEqual(['B', 'C', 'D']);
    expect(marks('', '', 'B', '')).toEqual(['A', 'C', 'B', 'D']);
    expect(marks('', ' annexure-a ', '')).toEqual(['B', 'annexure-a', 'C']);
    expect(marks('Z', '')).toEqual(['Z', 'AA']);
  });
  it('do not count on from marks that are not letters', () => {
    expect(marks('P-1', '', '1', '')).toEqual(['P-1', 'A', '1', 'B']);
  });
  it('two typed marks that are the same are reported', () => {
    expect(repeatedMarks(['', 'A', 'B', ' annexure-a', 'B', 'C'])).toEqual(['A', 'B']);
    expect(repeatedMarks(['', '', 'A', 'B'])).toEqual([]);
  });
});
