/**
 * Paper-book builder: title page + index + every document merged, "Page n of N" on every page and an
 * "Annexure-X" stamp on the first page of each annexure. Runs entirely in the browser with pdf-lib.
 */
import { concatTransformationMatrix, PDFDocument, popGraphicsState, pushGraphicsState, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { saveDocument } from './docText';
import { formatPk, todayKey } from './dates';
import { A4, times, Writer } from './pdfDocs';
import { hasArabic, type PdfBuildOpts } from './pdfUrdu';
import { titleSides } from './templates';
import type { DocFile } from '../types';

export interface PaperBookItem {
  title: string;
  /** Annexure letter ("A"); leave empty for the main petition or other unmarked documents. */
  annexure?: string;
  bytes: Uint8Array | ArrayBuffer;
}

export interface PaperBookInput {
  caseTitle: string;
  caseNo: string;
  court: string;
  /** Optional line under the title, e.g. the chamber filing it. */
  filedBy?: string;
  items: PaperBookItem[];
}

/** 0 → A, 25 → Z, 26 → AA. */
export function annexureLetter(i: number): string {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** "Annexure-b" and " B " are the same mark. */
const markOf = (s: string) => s.trim().replace(/^annexure[-\s]*/i, '').toUpperCase();

/**
 * The mark of each document: null for one that is not an annexure, '' for an automatic letter, else what was typed.
 * Automatic letters go on from the last typed letter and skip every letter already used anywhere in the list.
 */
export function annexureLetters(typed: (string | null)[]): string[] {
  const used = new Set(typed.filter((t): t is string => !!t?.trim()).map(markOf));
  let next = 0;
  return typed.map((t) => {
    if (t === null) return '';
    const mark = markOf(t);
    if (mark) {
      // Only a plain letter ("B", "AB") has one after it; "P-1" or "1" does not.
      if (/^[A-Z]{1,2}$/.test(mark)) next = [...mark].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
      return t.trim();
    }
    while (used.has(annexureLetter(next))) next++;
    const letter = annexureLetter(next++);
    used.add(letter);
    return letter;
  });
}

/** Marks carried by more than one document. */
export function repeatedMarks(letters: string[]): string[] {
  const marks = letters.map(markOf).filter(Boolean);
  return [...new Set(marks.filter((m, i) => marks.indexOf(m) !== i))];
}

/** A PDF with a password or restrictions. pdf-lib cannot unlock it, so its pages would be copied blank. */
export class ProtectedPdfError extends Error {}

/** Open a PDF for the book and count its pages. */
export async function openPdf(bytes: Uint8Array | ArrayBuffer): Promise<{ doc: PDFDocument; pages: number }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  // Before counting: a newer protected file cannot even be counted, and would be called damaged.
  if (doc.isEncrypted) throw new ProtectedPdfError('This PDF is protected');
  return { doc, pages: doc.getPageCount() };
}

/** Columns of the index, and the height of one row with a one-line description. */
const COLS = { sr: 60, desc: 100, ann: 400, pages: 475, end: A4[0] - 60 };
const INDEX_ROW = 24;
const INDEX_ROOM = 24 * INDEX_ROW;

/**
 * Where each document lands once the title page and index pages are put in front. 1-based, inclusive.
 * `rowHeights` (from indexRowHeights) gives each index row its height; without it every row is one line.
 */
export function planPaperBook(pageCounts: number[], rowHeights: number[] = []) {
  let indexPages = 1;
  let used = 0;
  /** The index page (from 0) each row is printed on. */
  const rowPages = pageCounts.map((_, i) => {
    const h = rowHeights[i] ?? INDEX_ROW;
    if (used > 0 && used + h > INDEX_ROOM) {
      indexPages++;
      used = 0;
    }
    used += h;
    return indexPages - 1;
  });
  const frontPages = 1 + indexPages;
  let next = frontPages + 1;
  const ranges = pageCounts.map((n) => {
    const r: [number, number] = [next, next + n - 1];
    next += n;
    return r;
  });
  return { indexPages, frontPages, rowPages, ranges, total: next - 1 };
}

const INK = rgb(0.08, 0.08, 0.08);
const SOFT = rgb(0.35, 0.35, 0.35);

/** An index description, wrapped in its column. */
const description = (w: Writer, title: string) => w.block(title, { width: COLS.ann - COLS.desc - 10, size: 11, color: INK, lineHeight: 14, alignBaseline: true });
const rowHeight = (b: { height: number }) => b.height + INDEX_ROW - 14;

const measured = new Map<string, number>();
/** The height of each index row as it will be printed, so the screen can show the same page numbers as the book. */
export async function indexRowHeights(titles: string[], opts: PdfBuildOpts = {}): Promise<number[]> {
  if (titles.some((t) => !measured.has(t))) {
    const doc = await PDFDocument.create();
    const w = new Writer(doc, await times(doc), undefined, A4, opts.renderer);
    for (const t of titles) if (!measured.has(t)) measured.set(t, rowHeight(await description(w, t)));
  }
  return titles.map((t) => measured.get(t)!);
}

/** The part of the page that is shown: the crop box, which never reaches past the sheet itself. A box may be given corner by corner in any order. */
function visibleBox(page: PDFPage) {
  const [sheet, crop] = [page.getMediaBox(), page.getCropBox()].map((b) => ({
    x0: Math.min(b.x, b.x + b.width),
    x1: Math.max(b.x, b.x + b.width),
    y0: Math.min(b.y, b.y + b.height),
    y1: Math.max(b.y, b.y + b.height),
  }));
  const both = { x0: Math.max(sheet.x0, crop.x0), x1: Math.min(sheet.x1, crop.x1), y0: Math.max(sheet.y0, crop.y0), y1: Math.min(sheet.y1, crop.y1) };
  const { x0, x1, y0, y1 } = both.x1 > both.x0 && both.y1 > both.y0 ? both : sheet;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Draw in the page as the reader sees it: (0, 0) is its visible bottom left corner and `width` runs along its
 * visible bottom edge, whatever rotation or crop the page was saved with.
 */
function onVisiblePage(page: PDFPage, draw: (width: number, height: number) => void) {
  const { x, y, width, height } = visibleBox(page);
  const angle = ((page.getRotation().angle % 360) + 360) % 360;
  page.pushOperators(
    pushGraphicsState(),
    angle === 90
      ? concatTransformationMatrix(0, 1, -1, 0, x + width, y)
      : angle === 180
        ? concatTransformationMatrix(-1, 0, 0, -1, x + width, y + height)
        : angle === 270
          ? concatTransformationMatrix(0, -1, 1, 0, x, y + height)
          : concatTransformationMatrix(1, 0, 0, 1, x, y),
  );
  const turned = angle === 90 || angle === 270;
  draw(turned ? height : width, turned ? width : height);
  page.pushOperators(popGraphicsState());
}

export async function buildPaperBook(input: PaperBookInput, opts: PdfBuildOpts = {}): Promise<Uint8Array> {
  if (!input.items.length) throw new Error('Add at least one PDF to the paper book.');
  const sources: { doc: PDFDocument; pages: number }[] = [];
  for (const item of input.items) {
    try {
      sources.push(await openPdf(item.bytes));
    } catch (e) {
      if (e instanceof ProtectedPdfError) throw new Error(`"${item.title}" is a protected PDF and would come out blank. Open it, print it to a new PDF, and add that.`);
      throw new Error(`Could not read "${item.title}". It may be damaged or not a PDF.`);
    }
  }

  const out = await PDFDocument.create();
  out.setTitle(`Paper book - ${input.caseTitle}`);
  const fonts = await times(out);
  const { regular, bold, italic } = fonts;
  // The Writer draws Urdu names and titles; its first page is the title page.
  const w = new Writer(out, fonts, { top: 36, bottom: 36, left: 36, right: 36 }, A4, opts.renderer);
  const rows = [];
  for (const item of input.items) rows.push(await description(w, item.title));
  const plan = planPaperBook(sources.map((s) => s.pages), rows.map(rowHeight));

  // (a) Title page
  const title = w.page;
  const [W, H] = A4;
  /** Centred text with its first line at `y`. Returns its height. */
  const centre = async (page: PDFPage, text: string, y: number, font: PDFFont, size: number, lineHeight = size * 1.4) => {
    const b = await w.block(text, { width: W - 160, size, font, bold: font === bold, color: INK, align: 'center', lineHeight, alignBaseline: true });
    b.draw(80, y + size, page);
    return b.height;
  };
  title.drawRectangle({ x: 36, y: 36, width: W - 72, height: H - 72, borderColor: INK, borderWidth: 1.5 });
  title.drawRectangle({ x: 42, y: 42, width: W - 84, height: H - 84, borderColor: INK, borderWidth: 0.5 });
  let y = H - 130;
  const court = hasArabic(input.court) ? input.court : `IN THE ${input.court.toUpperCase().replace(/^IN THE /, '')}`;
  y -= (await centre(title, court, y, bold, 18, 26)) + 20;
  y -= (await centre(title, input.caseNo, y, bold, 14)) + 40;
  // Split at the first "v." only, so a title with a second one keeps every party.
  const [pet, resp] = titleSides(input.caseTitle);
  y -= await centre(title, pet || input.caseTitle, y, bold, 16, 22);
  if (pet && resp) {
    await centre(title, '……Petitioner(s)', y, italic, 11);
    y -= 40;
    await centre(title, 'VERSUS', y, bold, 13);
    y -= 40;
    y -= await centre(title, resp, y, bold, 16, 22);
    await centre(title, '……Respondent(s)', y, italic, 11);
  }
  // Lower down when a long title needs the room.
  const yBook = Math.min(300, y - 50);
  await centre(title, 'PAPER BOOK', yBook, bold, 26);
  await centre(title, `Containing ${input.items.length} document${input.items.length === 1 ? '' : 's'} · ${plan.total} pages`, yBook - 30, regular, 12);
  const filedH = input.filedBy ? await centre(title, `Filed through: ${input.filedBy}`, 150, regular, 12) : 0;
  await centre(title, formatPk(todayKey()), Math.min(128, 145 - filedH), regular, 11);

  // (b) Index
  for (let p = 0; p < plan.indexPages; p++) {
    const page = out.addPage(A4);
    let iy = H - 80;
    await centre(page, p === 0 ? 'INDEX' : 'INDEX (continued)', iy, bold, 18);
    iy -= 36;
    page.drawLine({ start: { x: COLS.sr, y: iy + 14 }, end: { x: COLS.end, y: iy + 14 }, thickness: 1, color: INK });
    for (const [x, t] of [
      [COLS.sr, 'Sr.'],
      [COLS.desc, 'Description of documents'],
      [COLS.ann, 'Annexure'],
      [COLS.pages, 'Pages'],
    ] as const)
      page.drawText(t, { x, y: iy, size: 11, font: bold, color: INK });
    iy -= 8;
    page.drawLine({ start: { x: COLS.sr, y: iy }, end: { x: COLS.end, y: iy }, thickness: 0.6, color: INK });
    iy -= 20;
    for (const [i, item] of input.items.entries()) {
      if (plan.rowPages[i] !== p) continue;
      const [a, b] = plan.ranges[i];
      page.drawText(`${i + 1}.`, { x: COLS.sr, y: iy, size: 11, font: regular, color: INK });
      rows[i].draw(COLS.desc, iy + 11, page);
      const mark = await w.block(item.annexure || '—', { width: COLS.pages - COLS.ann - 14, size: 11, color: INK, alignBaseline: true });
      mark.draw(COLS.ann + 12, iy + 11, page);
      page.drawText(a === b ? `${a}` : `${a} – ${b}`, { x: COLS.pages, y: iy, size: 11, font: regular, color: INK });
      iy -= rowHeight(rows[i]);
    }
    page.drawLine({ start: { x: COLS.sr, y: iy + 12 }, end: { x: COLS.end, y: iy + 12 }, thickness: 0.6, color: INK });
  }

  // (c) Documents, with (e) the annexure stamp on each annexure's first page
  for (const [i, { doc }] of sources.entries()) {
    const copied = await out.copyPages(doc, doc.getPageIndices());
    copied.forEach((pg) => out.addPage(pg));
    const ann = input.items[i].annexure?.trim();
    if (!ann || !copied.length) continue;
    const label = await w.block(`Annexure-${ann.replace(/^annexure[-\s]*/i, '')}`, { width: 200, size: 13, font: bold, bold: true, color: INK, alignBaseline: true });
    onVisiblePage(copied[0], (width, height) => {
      const bx = width - label.width - 24 - 28;
      const by = height - 28 - 26;
      copied[0].drawRectangle({ x: bx, y: by, width: label.width + 24, height: 26, color: rgb(1, 1, 1), borderColor: INK, borderWidth: 1.2 });
      label.draw(bx + 12, by + 8 + 13, copied[0]);
    });
  }

  // (d) Page numbers
  const pages = out.getPages();
  pages.forEach((pg, i) => {
    const t = `Page ${i + 1} of ${pages.length}`;
    const size = 10;
    const tw = regular.widthOfTextAtSize(t, size);
    onVisiblePage(pg, (width) => {
      const x = (width - tw) / 2;
      pg.drawRectangle({ x: x - 6, y: 14, width: tw + 12, height: 16, color: rgb(1, 1, 1), opacity: 0.85 });
      pg.drawText(t, { x, y: 18, size, font: regular, color: i < plan.frontPages ? SOFT : INK });
    });
  });

  return out.save();
}

/** Save a built paper book to the case's documents (folder "Pleadings"). */
export async function savePaperBookToCase(bytes: Uint8Array, name: string, meta: { caseId?: string; uploadedBy: string }): Promise<DocFile> {
  return saveDocument(new Blob([bytes as BlobPart], { type: 'application/pdf' }), name, { folder: 'Pleadings', ...meta });
}
