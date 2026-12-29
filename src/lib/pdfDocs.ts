/**
 * PDFs made in the browser with pdf-lib (Times): fee receipts, case-status sheets and draft exports.
 * The standard fonts only cover Western characters, so any string with Urdu in it is drawn by the browser on a
 * canvas and placed as an image (see pdfUrdu.ts); `Writer.textAuto` / `pairsAuto` / `block` pick per string.
 * The fee receipt and case-status sheet can also be printed with Urdu wording (`lang: 'ur' | 'both'`).
 */
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { formatPk, formatTime } from './dates';
import { invoiceTotals, type InvoiceLine } from './invoice';
import {
  UR,
  amountInWordsUrdu,
  baseDirection,
  canvasArabicRenderer,
  fill,
  formatPkUrdu,
  hasArabic,
  modeUrdu,
  rtl,
  rupeesUrdu,
  statusUrdu,
  urduClock,
  type ArabicRenderer,
  type PdfBuildOpts,
  type PdfLang,
} from './pdfUrdu';

export type { ArabicRenderer, PdfBuildOpts, PdfLang } from './pdfUrdu';

export const A4: [number, number] = [595.28, 841.89];
export const INK = rgb(0.11, 0.1, 0.09);
export const SOFT = rgb(0.4, 0.38, 0.35);
export const BRONZE = rgb(0.62, 0.45, 0.24);
export const LINE = rgb(0.85, 0.82, 0.77);

type Color = ReturnType<typeof rgb>;

/** Marks that show nothing on paper: soft hyphen, zero-width characters, direction marks, byte-order mark. */
const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
/** Characters often pasted from Word, WhatsApp or a website that Times lacks, and what to print for them. */
const LOOKALIKE: [RegExp, string][] = [
  [/[\u2010\u2011\u2212]/g, '-'],
  [/\u2012/g, '–'],
  [/\u2015/g, '—'],
  [/[\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, ' '],
  [/[₨₹]\s*(?=\d)/g, 'Rs '],
  [/[₨₹]/g, 'Rs'],
];

function encodable(ch: string, font: PDFFont): boolean {
  try {
    font.widthOfTextAtSize(ch, 10);
    return true;
  } catch {
    return false;
  }
}

/** What prints for one character: itself, the same letter without its accent, or "?". */
function printable(ch: string, font: PDFFont): string {
  if (encodable(ch, font)) return ch;
  if (/\p{M}/u.test(ch)) return '';
  // Letters only: taking apart a sign such as "not equal" would change what it says.
  const plain = /\p{L}/u.test(ch) ? ch.normalize('NFKD').replace(/\p{M}/gu, '') : '';
  return plain && plain !== ch && encodable(plain, font) ? plain : '?';
}

const safeCache = new WeakMap<PDFFont, Map<string, string>>();
/** Text the font can draw, so drawing never throws: look-alikes for common pasted characters, "?" for the rest. */
export function pdfSafe(text: string, font: PDFFont): string {
  let cache = safeCache.get(font);
  if (!cache) {
    cache = new Map();
    safeCache.set(font, cache);
  }
  let t = text.replace(/\t/g, '    ').replace(/\r/g, '').replace(INVISIBLE, '').normalize('NFC');
  for (const [re, to] of LOOKALIKE) t = t.replace(re, to);
  let out = '';
  for (const ch of t) {
    let safe = cache.get(ch);
    if (safe === undefined) {
      safe = printable(ch, font);
      cache.set(ch, safe);
    }
    out += safe;
  }
  return out;
}

/** The characters of a draft its PDF can only show as "?". Urdu paragraphs are drawn by the browser, so they lose nothing. */
export async function lostInPdf(text: string): Promise<string[]> {
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.TimesRoman);
  const latin = text.split('\n').filter((p) => !hasArabic(p)).join('');
  return [...new Set(latin)].filter((ch) => ch !== '?' && pdfSafe(ch, font) === '?');
}

/** Split text into lines no wider than `width`; blank lines in the input are kept. */
export function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const safe = pdfSafe(para, font);
    if (!safe.trim()) {
      out.push('');
      continue;
    }
    const indent = safe.match(/^\s*/)?.[0] ?? '';
    let line = indent;
    for (const word of safe.trim().split(/\s+/)) {
      const tryLine = line.trim() ? `${line} ${word}` : `${line}${word}`;
      if (font.widthOfTextAtSize(tryLine, size) <= width) {
        line = tryLine;
        continue;
      }
      if (line.trim()) out.push(line);
      // A single word wider than the line is broken by characters.
      let w = word;
      while (font.widthOfTextAtSize(w, size) > width) {
        let n = w.length - 1;
        while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > width) n--;
        out.push(w.slice(0, n));
        w = w.slice(n);
      }
      line = w;
    }
    out.push(line);
  }
  return out;
}

const ONES = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function under100(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}
function under1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? under100(r) : ''].filter(Boolean).join(' ');
}

/** "Rupees One Lakh Fifty Thousand Only" (lakh/crore, as written on Pakistani receipts). Paisa are dropped. */
export function amountInWords(amount: number): string {
  let n = Math.floor(Math.abs(amount));
  if (n === 0) return 'Rupees Zero Only';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${crore >= 1000 ? amountInWords(crore).replace(/^Rupees |\sOnly$/g, '') : under1000(crore)} Crore`);
  if (lakh) parts.push(`${under100(lakh)} Lakh`);
  if (thousand) parts.push(`${under100(thousand)} Thousand`);
  if (n) parts.push(under1000(n));
  return `Rupees ${parts.join(' ')} Only`;
}

export const rupees = (n: number) => `Rs ${n.toLocaleString('en-PK')}`;

/** A measured piece of text, ready to draw with its top-left corner at (x, yTop). */
export interface Block {
  width: number;
  height: number;
  draw: (x: number, yTop: number, page?: PDFPage) => void;
}
export interface BlockOpts {
  /** Space the text is wrapped and aligned in. */
  width: number;
  size?: number;
  font?: PDFFont;
  /** Bold for Urdu (vector text takes `font`). */
  bold?: boolean;
  color?: Color;
  align?: 'left' | 'center' | 'right';
  /** Vector line height; default 1.4 × size. */
  lineHeight?: number;
  /** Distance from the top of a vector line to its baseline; default = size. */
  ascent?: number;
  /**
   * Level the first Urdu line with vector text drawn beside it (table rows, label/value pairs). Tall letters may
   * then rise a few points above the top, so leave it off for text stacked right under another line.
   */
  alignBaseline?: boolean;
}
type TextOpts = { size?: number; font?: PDFFont; color?: Color; align?: 'left' | 'center' | 'right'; gap?: number; x?: number; width?: number };
/** A pair label: one string, or several stacked (English over Urdu). */
export type PairLabel = string | string[];

const LONG_URDU = 900;
/**
 * A very long Urdu paragraph in parts of at most LONG_URDU characters, cut at the end of a sentence where there is
 * one. Each part is one picture, so a whole one longer than a page would be shrunk until nobody can read it.
 */
export function urduParts(para: string): string[] {
  const out: string[] = [];
  let rest = para;
  while (rest.length > LONG_URDU && hasArabic(rest)) {
    const head = rest.slice(0, LONG_URDU);
    const stop = Math.max(head.lastIndexOf('۔ '), head.lastIndexOf('؟ '), head.lastIndexOf('. '));
    const at = stop > LONG_URDU / 2 ? stop + 1 : head.lastIndexOf(' ');
    if (at <= 0) break;
    out.push(rest.slice(0, at));
    rest = rest.slice(at).trimStart();
  }
  out.push(rest);
  return out;
}

/** Several blocks one under the other. */
export function stackBlocks(parts: Block[]): Block {
  return {
    width: Math.max(0, ...parts.map((p) => p.width)),
    height: parts.reduce((a, p) => a + p.height, 0),
    draw: (x, yTop, page) => {
      let y = yTop;
      for (const p of parts) {
        p.draw(x, y, page);
        y -= p.height;
      }
    },
  };
}

/** A simple top-down writer that starts new pages as needed. */
export class Writer {
  page!: PDFPage;
  y = 0;
  /** Draws Urdu text as images. Without one, Urdu falls back to "?" like before. */
  renderer?: ArabicRenderer;
  private images = new Map<string, Promise<{ img: PDFImage; widthPt: number; heightPt: number; baselinePt?: number } | null>>();
  constructor(
    public doc: PDFDocument,
    public fonts: { regular: PDFFont; bold: PDFFont; italic: PDFFont },
    public margin = { top: 72, bottom: 72, left: 72, right: 72 },
    public size: [number, number] = A4,
    renderer?: ArabicRenderer,
  ) {
    this.renderer = renderer;
    this.newPage();
  }
  get width() {
    return this.size[0] - this.margin.left - this.margin.right;
  }
  newPage() {
    this.page = this.doc.addPage(this.size);
    this.y = this.size[1] - this.margin.top;
  }
  ensure(h: number) {
    if (this.y - h < this.margin.bottom) this.newPage();
  }
  text(t: string, o: TextOpts = {}) {
    const size = o.size ?? 11;
    const font = o.font ?? this.fonts.regular;
    const x0 = o.x ?? this.margin.left;
    const w = o.width ?? this.width - (x0 - this.margin.left);
    const lh = size * 1.4;
    for (const line of wrapText(t, font, size, w)) {
      this.ensure(lh);
      const lw = font.widthOfTextAtSize(line, size);
      const x = o.align === 'center' ? x0 + (w - lw) / 2 : o.align === 'right' ? x0 + w - lw : x0;
      if (line) this.page.drawText(line, { x, y: this.y - size, size, font, color: o.color ?? INK });
      this.y -= lh;
    }
    this.y -= o.gap ?? 0;
  }
  rule(color = LINE, thickness = 0.8) {
    this.ensure(8);
    this.page.drawLine({ start: { x: this.margin.left, y: this.y }, end: { x: this.size[0] - this.margin.right, y: this.y }, thickness, color });
    this.y -= 10;
  }
  /** Label/value pairs in two columns. */
  pairs(rows: [string, string][], labelWidth = 130) {
    for (const [k, v] of rows) {
      const lines = wrapText(v || '—', this.fonts.regular, 11, this.width - labelWidth);
      this.ensure(lines.length * 15.4 + 2);
      this.page.drawText(pdfSafe(k, this.fonts.bold), { x: this.margin.left, y: this.y - 11, size: 10, font: this.fonts.bold, color: SOFT });
      for (const l of lines) {
        this.page.drawText(l, { x: this.margin.left + labelWidth, y: this.y - 11, size: 11, font: this.fonts.regular, color: INK });
        this.y -= 15.4;
      }
      this.y -= 2;
    }
  }

  /** Vector lines (Latin text). */
  private vectorBlock(t: string, o: BlockOpts): Block {
    const size = o.size ?? 11;
    const font = o.font ?? this.fonts.regular;
    const lh = o.lineHeight ?? size * 1.4;
    const asc = o.ascent ?? size;
    const lines = wrapText(t, font, size, o.width);
    const widths = lines.map((l) => font.widthOfTextAtSize(l, size));
    return {
      width: Math.max(0, ...widths),
      height: lines.length * lh,
      draw: (x0, yTop, page = this.page) => {
        lines.forEach((line, i) => {
          if (!line) return;
          const x = o.align === 'center' ? x0 + (o.width - widths[i]) / 2 : o.align === 'right' ? x0 + o.width - widths[i] : x0;
          page.drawText(line, { x, y: yTop - asc - i * lh, size, font, color: o.color ?? INK });
        });
      },
    };
  }

  /** One Urdu (or mixed) paragraph as a picture; a failed render falls back to vector text. */
  private async urduBlock(t: string, o: BlockOpts): Promise<Block> {
    const size = o.size ?? 11;
    const color = o.color ?? INK;
    const align = o.align ?? 'left';
    const key = [t, size, o.bold ? 1 : 0, color.red, color.green, color.blue, o.width, align].join('|');
    let got = this.images.get(key);
    if (!got) {
      const renderer = this.renderer ?? canvasArabicRenderer;
      got = renderer(t, { sizePt: size, color: [color.red, color.green, color.blue], maxWidthPt: o.width, align, bold: o.bold })
        .then(async (r) => ({ img: await this.doc.embedPng(r.png), widthPt: r.widthPt, heightPt: r.heightPt, baselinePt: r.baselinePt }))
        .catch(() => null);
      this.images.set(key, got);
    }
    const r = await got;
    if (!r) return this.vectorBlock(t, o);
    // Never wider than the space, never taller than a page.
    const k = Math.min(1, o.width / r.widthPt, (this.size[1] - this.margin.top - this.margin.bottom) / r.heightPt);
    const iw = r.widthPt * k;
    const ih = r.heightPt * k;
    // Sit the first line on the same baseline a vector line would use (tall Nastaliq letters may rise a little
    // above the top); without a baseline from the renderer the picture simply hangs from the top.
    const asc = o.ascent ?? size;
    const lift = !o.alignBaseline || r.baselinePt === undefined ? 0 : Math.max(-size, Math.min(size * 0.6, r.baselinePt * k - asc));
    return {
      width: iw,
      height: Math.max(0, ih - lift),
      draw: (x0, yTop, page = this.page) => {
        const x = align === 'center' ? x0 + (o.width - iw) / 2 : align === 'right' ? x0 + o.width - iw : x0;
        page.drawImage(r.img, { x, y: yTop + lift - ih, width: iw, height: ih });
      },
    };
  }

  /** Measure text without drawing it: Latin paragraphs as vector lines, Urdu ones through the renderer. */
  async block(t: string, o: BlockOpts): Promise<Block> {
    if (!hasArabic(t)) return this.vectorBlock(t, o);
    const parts: Block[] = [];
    for (const [i, para] of t.split('\n').flatMap(urduParts).entries()) {
      const po = i ? { ...o, alignBaseline: false } : o;
      parts.push(hasArabic(para) ? await this.urduBlock(para, po) : this.vectorBlock(para, po));
    }
    return stackBlocks(parts);
  }

  /** The same text in pieces that can run on over a page break: Latin line by line, Urdu by paragraph. */
  async pieces(t: string, o: BlockOpts): Promise<Block[]> {
    const parts: Block[] = [];
    for (const para of t.split('\n').flatMap(urduParts)) {
      if (hasArabic(para)) parts.push(await this.urduBlock(para, o));
      else for (const line of wrapText(para, o.font ?? this.fonts.regular, o.size ?? 11, o.width)) parts.push(this.vectorBlock(line, o));
    }
    return parts;
  }

  /** Like `text`, but Urdu paragraphs are drawn by the renderer instead of printing "?". */
  async textAuto(t: string, o: TextOpts & { bold?: boolean } = {}) {
    if (!hasArabic(t)) return this.text(t, o);
    const size = o.size ?? 11;
    const x0 = o.x ?? this.margin.left;
    const w = o.width ?? this.width - (x0 - this.margin.left);
    for (const para of t.split('\n').flatMap(urduParts)) {
      if (!hasArabic(para)) {
        this.text(para, { ...o, gap: 0 });
        continue;
      }
      const b = await this.block(para, { width: w, size, font: o.font, bold: o.bold ?? o.font === this.fonts.bold, color: o.color, align: o.align });
      this.ensure(b.height);
      b.draw(x0, this.y);
      this.y -= b.height;
    }
    this.y -= o.gap ?? 0;
  }
  /** Alias of `textAuto`. */
  textRich(t: string, o: TextOpts & { bold?: boolean } = {}) {
    return this.textAuto(t, o);
  }

  /**
   * Label/value pairs that may hold Urdu. `rtl` puts the labels on the right and right-aligns everything
   * (for the Urdu PDFs); a label given as several strings is stacked (English over Urdu).
   */
  async pairsAuto(rows: [PairLabel, string][], labelWidth = 130, o: { rtl?: boolean } = {}) {
    const align = o.rtl ? 'right' : 'left';
    const labelW = labelWidth - 6;
    const valueW = this.width - labelWidth;
    for (const [k, v] of rows) {
      const labels = Array.isArray(k) ? k : [k];
      const lab = stackBlocks(
        await Promise.all(
          labels.map((l, i) => this.block(l, { width: labelW, size: 10, font: this.fonts.bold, bold: true, color: SOFT, align, lineHeight: 14, ascent: 11, alignBaseline: i === 0 })),
        ),
      );
      const val = await this.block(v || '—', { width: valueW, size: 11, align, lineHeight: 15.4, ascent: 11, alignBaseline: true });
      const h = Math.max(lab.height, val.height);
      this.ensure(h + 2);
      if (o.rtl) {
        lab.draw(this.margin.left + this.width - labelW, this.y);
        val.draw(this.margin.left, this.y);
      } else {
        lab.draw(this.margin.left, this.y);
        val.draw(this.margin.left + labelWidth, this.y);
      }
      this.y -= h + 2;
    }
  }
}

/** Draw the chamber logo (a PNG/JPEG data URL) centred at the top of the page. A bad image is skipped, never an error. */
export async function drawLogo(w: Writer, dataUrl?: string, maxH = 46) {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(dataUrl ?? '');
  if (!m) return;
  try {
    const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    const img = /png/i.test(m[1]) ? await w.doc.embedPng(bytes) : await w.doc.embedJpg(bytes);
    const scale = Math.min(maxH / img.height, 160 / img.width, 1);
    const iw = img.width * scale;
    const ih = img.height * scale;
    w.ensure(ih + 6);
    w.page.drawImage(img, { x: w.margin.left + (w.width - iw) / 2, y: w.y - ih, width: iw, height: ih });
    w.y -= ih + 6;
  } catch {
    /* unreadable image: print the letterhead without it */
  }
}

export async function times(doc: PDFDocument) {
  return {
    regular: await doc.embedFont(StandardFonts.TimesRoman),
    bold: await doc.embedFont(StandardFonts.TimesRomanBold),
    italic: await doc.embedFont(StandardFonts.TimesRomanItalic),
  };
}

let markBytes: Promise<Uint8Array | null> | null = null;
/** The Wakeel Pro mark as PNG bytes, fetched once from the site (null outside a browser or if it fails). */
function loadMark() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return Promise.resolve(null);
  markBytes ??= fetch('/brand/mark-bronze.png')
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .then((b) => (b ? new Uint8Array(b) : null))
    .catch(() => null);
  return markBytes;
}

/**
 * A small, quiet "Wakeel Pro" mark in the bottom-right corner of every page. The chamber's own
 * logo and name stay the letterhead; this is just the maker's mark. Skipped if the image can't load.
 */
export async function brandFooter(doc: PDFDocument) {
  try {
    const bytes = await loadMark();
    if (!bytes) return;
    const img = await doc.embedPng(bytes);
    const font = await doc.embedFont(StandardFonts.TimesRoman);
    const h = 11;
    const iw = (img.width / img.height) * h;
    const label = 'Wakeel Pro';
    const size = 7.5;
    const tw = font.widthOfTextAtSize(label, size);
    for (const p of doc.getPages()) {
      const { width } = p.getSize();
      const right = width - 40;
      p.drawText(label, { x: right - tw, y: 21, size, font, color: SOFT, opacity: 0.8 });
      p.drawImage(img, { x: right - tw - 3 - iw, y: 18, width: iw, height: h, opacity: 0.55 });
    }
  } catch {
    /* never block a document over the footer mark */
  }
}

/** "Page n of N" bottom-centre on every page. */
export function numberPages(doc: PDFDocument, font: PDFFont, size = 9) {
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const t = `Page ${i + 1} of ${pages.length}`;
    const { width } = p.getSize();
    p.drawText(t, { x: (width - font.widthOfTextAtSize(t, size)) / 2, y: 24, size, font, color: SOFT });
  });
}

/** "صفحہ n از N" bottom-centre on every page (Urdu PDFs). */
async function numberPagesUrdu(w: Writer, size = 9) {
  const pages = w.doc.getPages();
  for (const [i, p] of pages.entries()) {
    const { width } = p.getSize();
    const b = await w.block(fill(UR.page, { n: i + 1, total: pages.length }), { width: width - 40, size, color: SOFT, align: 'center' });
    b.draw(20, 14 + b.height, p);
  }
}

export interface FeeReceiptInput {
  receiptNo: string;
  chamberName: string;
  /** Line under the name; defaults to "Advocates & Legal Consultants". */
  tagline?: string;
  /** Address, phone and email, printed as one line. */
  contact?: string;
  /** Logo as a PNG/JPEG data URL. */
  logo?: string;
  clientName: string;
  caseTitle: string;
  caseNo: string;
  amount: number;
  mode: string;
  date: string;
  note?: string;
  /** Wording of the receipt: English (default), Urdu (right-to-left) or both. */
  lang?: PdfLang;
}

const DEFAULT_TAGLINE = 'Advocates & Legal Consultants';

/** Label in the chosen language: English, Urdu, or English stacked over Urdu. */
const pick = (lang: PdfLang, en: string, ur: string): PairLabel => (lang === 'ur' ? ur : lang === 'both' ? [en, ur] : en);

const notFixed = (lang: PdfLang) => (lang === 'ur' ? UR.notFixed : lang === 'both' ? `Not fixed\n${UR.notFixed}` : 'Not fixed');
/** An agreed fee, or "Not fixed" for a case with payments but no agreed fee. */
const agreedFee = (lang: PdfLang, n: number) => (n > 0 ? (lang === 'ur' ? rupeesUrdu(n) : rupees(n)) : notFixed(lang));

export async function feeReceiptPdf(r: FeeReceiptInput, opts: PdfBuildOpts = {}): Promise<Uint8Array> {
  const lang = r.lang ?? 'en';
  const ur = lang === 'ur';
  const both = lang === 'both';
  const L = (en: string, u: string) => pick(lang, en, u);
  const doc = await PDFDocument.create();
  doc.setTitle(`Fee receipt ${r.receiptNo}`);
  const f = await times(doc);
  // The two-language receipt says everything twice; with less white space it still fits on one page.
  const w = new Writer(doc, f, both ? { top: 40, bottom: 38, left: 64, right: 64 } : { top: 64, bottom: 64, left: 64, right: 64 }, A4, opts.renderer);
  await drawLogo(w, r.logo);
  await w.textAuto(r.chamberName, { size: 20, font: f.bold, align: 'center' });
  const tagline = ur && (!r.tagline || r.tagline === DEFAULT_TAGLINE) ? UR.tagline : r.tagline || DEFAULT_TAGLINE;
  await w.textAuto(tagline, { size: 10, font: f.italic, color: SOFT, align: 'center', gap: r.contact ? 2 : 10 });
  if (r.contact) await w.textAuto(r.contact, { size: 9, color: SOFT, align: 'center', gap: 10 });
  w.rule(BRONZE, 1.2);
  if (!ur) w.text('FEE RECEIPT', { size: 15, font: f.bold, align: 'center', gap: both ? 0 : 8 });
  if (ur || both) await w.textAuto(UR.feeReceipt, { size: 15, font: f.bold, align: 'center', gap: 8 });

  const date = ur ? formatPkUrdu(r.date) : both ? `${formatPk(r.date)}\n${formatPkUrdu(r.date)}` : formatPk(r.date);
  await w.pairsAuto(
    [
      [L('Receipt No.', UR.receiptNo), r.receiptNo],
      [L('Date', UR.date), date],
    ],
    130,
    { rtl: ur },
  );
  w.y -= 8;
  if (!ur) {
    await w.textAuto(`Received with thanks from ${r.clientName} the sum of ${rupees(r.amount)} (${amountInWords(r.amount)}) as professional fee in the matter noted below.`, {
      size: 12,
      gap: both ? 4 : 12,
    });
  }
  if (ur || both) {
    await w.textAuto(rtl(fill(UR.receivedSentence, { client: r.clientName, amount: rupeesUrdu(r.amount), words: amountInWordsUrdu(r.amount) })), {
      size: 12,
      align: 'right',
      gap: both ? 6 : 12,
    });
  }
  const urMode = modeUrdu(r.mode);
  const amount = ur ? rupeesUrdu(r.amount) : rupees(r.amount);
  const words = ur ? amountInWordsUrdu(r.amount) : both ? `${amountInWords(r.amount)}\n${amountInWordsUrdu(r.amount)}` : amountInWords(r.amount);
  const mode = ur ? urMode : both && urMode !== r.mode ? `${r.mode}\n${urMode}` : r.mode;
  await w.pairsAuto(
    [
      [L('Case', UR.case), r.caseTitle],
      [L('Case No.', UR.caseNo), r.caseNo],
      [L('Amount', UR.amount), amount],
      [L('In words', UR.inWords), words],
      [L('Mode of payment', UR.mode), mode],
      ...(r.note ? ([[L('Note', UR.note), r.note]] as [PairLabel, string][]) : []),
    ],
    130,
    { rtl: ur },
  );
  w.y -= both ? 30 : 50;
  // The signature and the closing lines stay together: never a page with one sentence on it.
  w.ensure(both ? 100 : 75);
  // The signature goes at the end of the reading direction: bottom right in English, bottom left in Urdu.
  const sx = ur ? 64 : A4[0] - 64 - 180;
  w.page.drawLine({ start: { x: sx, y: w.y }, end: { x: sx + 180, y: w.y }, thickness: 0.8, color: INK });
  let sy = w.y - 4;
  if (!ur) {
    w.page.drawText('Signature & stamp', { x: sx + 45, y: w.y - 14, size: 10, font: f.italic, color: SOFT });
    sy -= 14;
  }
  if (ur || both) {
    const b = await w.block(UR.signature, { width: 180, size: 10, color: SOFT, align: 'center' });
    b.draw(sx, sy);
    sy -= b.height;
  }
  w.y = Math.min(w.y - 40, sy - 8);
  w.rule();
  if (!ur) w.text('This receipt is computer generated by Wakeel Pro. Please keep it for your record.', { size: 9, font: f.italic, color: SOFT, align: 'center' });
  if (ur || both) await w.textAuto(UR.receiptFooter, { size: 9, color: SOFT, align: 'center' });
  await brandFooter(doc);
  return doc.save();
}

export interface CaseStatusInput {
  chamberName: string;
  tagline?: string;
  contact?: string;
  logo?: string;
  clientName: string;
  caseTitle: string;
  caseNo: string;
  court: string;
  judge: string;
  stage: string;
  status: string;
  nextHearing?: string;
  hearings: { date: string; proceedings: string; nextDate?: string }[];
  fee?: { agreed: number; received: number; outstanding: number };
  date: string;
  /** Wording of the report: English (default), Urdu (right-to-left) or both. */
  lang?: PdfLang;
}

/** Date | proceedings | next date, right-to-left, repeating its header on each new page. */
async function hearingsTableUrdu(w: Writer, rows: string[][]) {
  const shares = [0.2, 0.6, 0.2];
  const widths = shares.map((k) => k * w.width);
  const pad = 4;
  const xOf = (i: number) => w.margin.left + w.width - widths.slice(0, i + 1).reduce((a, b) => a + b, 0);
  const cellOpts = (i: number): BlockOpts => ({ width: widths[i] - 2 * pad, size: 10.5, align: 'right', lineHeight: 14 });
  const cells = (vals: string[], head: boolean) =>
    Promise.all(vals.map((v, i) => w.block(v || '—', head ? { width: widths[i] - 2 * pad, size: 10, font: w.fonts.bold, bold: true, color: SOFT, align: 'right' } : cellOpts(i))));
  const header = await cells([UR.colDate, UR.colProceedings, UR.colNextDate], true);
  const headH = Math.max(...header.map((b) => b.height));
  const drawHead = () => {
    w.ensure(headH + 24);
    header.forEach((b, i) => b.draw(xOf(i) + pad, w.y));
    w.y -= headH + 2;
    w.page.drawLine({ start: { x: w.margin.left, y: w.y }, end: { x: w.margin.left + w.width, y: w.y }, thickness: 0.8, color: BRONZE });
    w.y -= 3;
  };
  drawHead();
  // Start a new page, under its own header, when `h` more points do not fit.
  const need = (h: number) => {
    if (w.y - h - 4 < w.margin.bottom) {
      w.newPage();
      drawHead();
    }
  };
  const fullPage = w.size[1] - w.margin.top - w.margin.bottom - headH - 5;
  for (const r of rows) {
    const bs = await cells(r, false);
    const h = Math.max(...bs.map((b) => b.height));
    if (h + 4 <= fullPage) {
      need(h);
      bs.forEach((b, i) => b.draw(xOf(i) + pad, w.y));
      w.y -= h;
    } else {
      // Taller than a page: the proceedings run on over the next pages, with the dates beside their first line.
      const parts = await w.pieces(r[1], cellOpts(1));
      const dates = Math.max(bs[0].height, bs[2].height);
      need(Math.max(dates, parts[0].height));
      for (const i of [0, 2]) bs[i].draw(xOf(i) + pad, w.y);
      for (const p of parts) {
        need(p.height);
        p.draw(xOf(1) + pad, w.y);
        w.y -= p.height;
      }
    }
    w.y -= 2;
    w.page.drawLine({ start: { x: w.margin.left, y: w.y }, end: { x: w.margin.left + w.width, y: w.y }, thickness: 0.4, color: LINE });
    w.y -= 3;
  }
}

export async function caseStatusPdf(c: CaseStatusInput, opts: PdfBuildOpts = {}): Promise<Uint8Array> {
  const lang = c.lang ?? 'en';
  const ur = lang === 'ur';
  const both = lang === 'both';
  const L = (en: string, u: string) => pick(lang, en, u);
  const doc = await PDFDocument.create();
  doc.setTitle(`Case status - ${c.caseTitle}`);
  const f = await times(doc);
  const w = new Writer(doc, f, undefined, A4, opts.renderer);
  const date = (iso: string) => (ur ? formatPkUrdu(iso) : formatPk(iso));
  await drawLogo(w, c.logo);
  await w.textAuto(c.chamberName, { size: 18, font: f.bold, align: 'center' });
  if (c.tagline) await w.textAuto(ur && c.tagline === DEFAULT_TAGLINE ? UR.tagline : c.tagline, { size: 10, font: f.italic, color: SOFT, align: 'center', gap: c.contact ? 2 : 6 });
  if (c.contact) await w.textAuto(c.contact, { size: 9, color: SOFT, align: 'center', gap: 6 });
  if (!ur) w.text('CASE STATUS REPORT', { size: 12, font: f.bold, color: BRONZE, align: 'center', gap: both ? 0 : 6 });
  if (ur || both) await w.textAuto(UR.caseStatus, { size: 12, font: f.bold, color: BRONZE, align: 'center', gap: 6 });
  w.rule(BRONZE, 1.2);

  const statusEn = c.status[0]?.toUpperCase() + c.status.slice(1);
  const status = ur ? statusUrdu(c.status) : both && statusUrdu(c.status) !== c.status ? `${statusEn}\n${statusUrdu(c.status)}` : statusEn;
  const time = c.nextHearing && /T/.test(c.nextHearing) ? (ur ? `، ${urduClock(formatTime(c.nextHearing))}` : `, ${formatTime(c.nextHearing)}`) : '';
  const next = c.nextHearing ? `${date(c.nextHearing)}${time}` : notFixed(lang);
  const rtl = { rtl: ur };
  await w.pairsAuto(
    [
      [L('Client', UR.client), c.clientName],
      [L('Case', UR.case), c.caseTitle],
      [L('Case No.', UR.caseNo), c.caseNo],
      [L('Court', UR.court), c.court],
      [L('Judge / Bench', UR.judge), c.judge],
      [L('Stage', UR.stage), c.stage],
      [L('Status', UR.status), status],
      [L('Next hearing', UR.nextHearing), next],
      [L('Report date', UR.reportDate), date(c.date)],
    ],
    130,
    rtl,
  );
  const sectionHead = async (en: string, u: string, gap: number) => {
    if (!ur) w.text(en, { size: 13, font: f.bold, gap: both ? 0 : gap });
    if (ur || both) await w.textAuto(u, { size: 13, font: f.bold, align: ur ? 'right' : 'left', gap });
  };
  if (c.fee) {
    const money = ur ? rupeesUrdu : rupees;
    w.y -= 6;
    await sectionHead('Fee', UR.fee, 2);
    await w.pairsAuto(
      [
        [L('Agreed', UR.agreed), agreedFee(lang, c.fee.agreed)],
        [L('Received', UR.received), money(c.fee.received)],
        [L('Outstanding', UR.outstanding), money(c.fee.outstanding)],
      ],
      130,
      rtl,
    );
  }
  w.y -= 6;
  await sectionHead('Hearing history', UR.hearingHistory, 4);
  const sorted = [...c.hearings].sort((a, b) => (a.date < b.date ? 1 : -1));
  if (ur) {
    if (!sorted.length) await w.textAuto(UR.noHearings, { color: SOFT, align: 'right' });
    else await hearingsTableUrdu(w, sorted.map((h) => [date(h.date), h.proceedings, h.nextDate ? date(h.nextDate) : '—']));
  } else {
    if (!sorted.length) w.text('No hearings recorded yet.', { font: f.italic, color: SOFT });
    if (!sorted.length && both) await w.textAuto(UR.noHearings, { color: SOFT });
    for (const h of sorted) {
      w.ensure(32);
      w.text(formatPk(h.date), { size: 10, font: f.bold, color: SOFT });
      await w.textAuto(h.proceedings + (h.nextDate ? ` Next date: ${formatPk(h.nextDate)}.` : ''), { x: w.margin.left + 12, gap: 4 });
    }
  }
  w.y -= 10;
  if (!ur) w.text('Prepared for the client’s information. Dates may change by order of the court.', { size: 9, font: f.italic, color: SOFT });
  if (ur || both) await w.textAuto(UR.statusFooter, { size: 9, color: SOFT, align: ur ? 'right' : 'left' });
  if (ur) await numberPagesUrdu(w);
  else numberPages(doc, f.regular);
  await brandFooter(doc);
  return doc.save();
}

const noSmall = (s: string) => !/\p{Ll}/u.test(s);
/**
 * Is this paragraph of a draft a heading? All capitals, or one that opens in capitals and is mostly capitals:
 * "Cr.P.C.", "No." and a name filled into it may carry small letters.
 */
function isHeading(para: string): boolean {
  const t = para.trim();
  const caps = t.match(/\p{Lu}/gu)?.length ?? 0;
  const small = t.match(/\p{Ll}/gu)?.length ?? 0;
  if (!caps || t.length > 400) return false;
  const opening = t.split(/\s+/).slice(0, 4);
  return !small || (opening.length === 4 && opening.every(noSmall) && caps >= 2 * small);
}

/** A drafted document on A4 with 1.5" left / 1" other margins, Times 12, numbered pages. Urdu paragraphs are right-aligned images. */
export async function draftPdf(title: string, text: string, opts: PdfBuildOpts = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const f = await times(doc);
  const w = new Writer(doc, f, { top: 72, bottom: 72, left: 108, right: 72 }, A4, opts.renderer);
  const lh = 12 * 1.5;
  const latin = (para: string) => {
    // Decided on the whole paragraph: the last words of an ordinary one ("489-F PPC") may be all capitals.
    const heading = isHeading(para);
    const font = heading ? f.bold : f.regular;
    for (const line of wrapText(heading ? para.trim() : para, font, 12, w.width)) {
      w.ensure(lh);
      const x = heading ? w.margin.left + (w.width - font.widthOfTextAtSize(line, 12)) / 2 : w.margin.left;
      if (line.trim()) w.page.drawText(line, { x, y: w.y - 12, size: 12, font, color: INK });
      w.y -= lh;
    }
  };
  for (const para of text.split('\n')) {
    if (!hasArabic(para)) {
      latin(para);
      continue;
    }
    for (const b of await w.pieces(para.trim(), { width: w.width, size: 12, align: baseDirection(para) === 'rtl' ? 'right' : 'left' })) {
      w.ensure(b.height);
      b.draw(w.margin.left, w.y);
      w.y -= b.height;
    }
    w.y -= 2;
  }
  numberPages(doc, f.regular);
  await brandFooter(doc);
  return doc.save();
}

export interface FeeStatementInput {
  chamberName: string;
  tagline?: string;
  contact?: string;
  logo?: string;
  clientName: string;
  /** Statement date (ISO). */
  date: string;
  cases: { title: string; caseNo: string; agreed: number; received: number; outstanding: number }[];
  payments: { date: string; caseTitle: string; mode: string; amount: number; note?: string }[];
  lang?: PdfLang;
}

/** One client's fees across all their cases: per case agreed / received / outstanding, every payment, and totals. */
export async function feeStatementPdf(s: FeeStatementInput, opts: PdfBuildOpts = {}): Promise<Uint8Array> {
  const lang = s.lang ?? 'en';
  const ur = lang === 'ur';
  const both = lang === 'both';
  const L = (en: string, u: string) => pick(lang, en, u);
  const money = ur ? rupeesUrdu : rupees;
  const date = (iso: string) => (ur ? formatPkUrdu(iso) : both ? `${formatPk(iso)}\n${formatPkUrdu(iso)}` : formatPk(iso));
  const doc = await PDFDocument.create();
  doc.setTitle(`Fee statement - ${s.clientName}`);
  const f = await times(doc);
  const w = new Writer(doc, f, undefined, A4, opts.renderer);
  await drawLogo(w, s.logo);
  await w.textAuto(s.chamberName, { size: 18, font: f.bold, align: 'center' });
  const tagline = ur && (!s.tagline || s.tagline === DEFAULT_TAGLINE) ? UR.tagline : s.tagline || DEFAULT_TAGLINE;
  await w.textAuto(tagline, { size: 10, font: f.italic, color: SOFT, align: 'center', gap: s.contact ? 2 : 6 });
  if (s.contact) await w.textAuto(s.contact, { size: 9, color: SOFT, align: 'center', gap: 6 });
  if (!ur) w.text('FEE STATEMENT', { size: 12, font: f.bold, color: BRONZE, align: 'center', gap: both ? 0 : 6 });
  if (ur || both) await w.textAuto(UR.feeStatement, { size: 12, font: f.bold, color: BRONZE, align: 'center', gap: 6 });
  w.rule(BRONZE, 1.2);
  const rtlOpt = { rtl: ur };
  await w.pairsAuto(
    [
      [L('Client', UR.client), s.clientName],
      [L('Statement date', UR.statementDate), date(s.date)],
    ],
    130,
    rtlOpt,
  );
  const head = async (en: string, u: string, gap = 2) => {
    if (!ur) w.text(en, { size: 13, font: f.bold, gap: both ? 0 : gap });
    if (ur || both) await w.textAuto(u, { size: 13, font: f.bold, align: ur ? 'right' : 'left', gap });
  };
  for (const c of s.cases) {
    w.y -= 6;
    w.ensure(90);
    await w.textAuto(c.title, { size: 12, font: f.bold, align: ur ? 'right' : 'left', gap: 2 });
    await w.pairsAuto(
      [
        [L('Case No.', UR.caseNo), c.caseNo || '—'],
        [L('Agreed', UR.agreed), agreedFee(lang, c.agreed)],
        [L('Received', UR.received), money(c.received)],
        [L('Outstanding', UR.outstanding), money(c.outstanding)],
      ],
      130,
      rtlOpt,
    );
  }
  w.y -= 6;
  await head('Payments', UR.payments, 4);
  const paid = [...s.payments].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!paid.length) {
    if (!ur) w.text('No payments recorded yet.', { font: f.italic, color: SOFT });
    if (ur || both) await w.textAuto(UR.noPayments, { color: SOFT, align: ur ? 'right' : 'left' });
  }
  for (const p of paid) {
    w.ensure(30);
    const mode = ur ? modeUrdu(p.mode) : p.mode;
    const line = ur
      ? rtl(`${formatPkUrdu(p.date)} — ${p.caseTitle} — ${mode} — ${rupeesUrdu(p.amount)}${p.note ? ` (${p.note})` : ''}`)
      : `${formatPk(p.date)}  ·  ${p.caseTitle}  ·  ${mode}  ·  ${rupees(p.amount)}${p.note ? `  (${p.note})` : ''}`;
    await w.textAuto(line, { size: 10.5, align: ur ? 'right' : 'left', gap: 3 });
  }
  const sum = (k: 'agreed' | 'received' | 'outstanding') => s.cases.reduce((n, c) => n + c[k], 0);
  w.y -= 8;
  w.rule(BRONZE, 1);
  await head('Total', UR.total, 2);
  await w.pairsAuto(
    [
      [L('Agreed', UR.agreed), agreedFee(lang, sum('agreed'))],
      [L('Received', UR.received), money(sum('received'))],
      [L('Outstanding', UR.outstanding), money(sum('outstanding'))],
    ],
    130,
    rtlOpt,
  );
  w.y -= 10;
  if (!ur) w.text('Computer generated by Wakeel Pro. Please tell the chamber about any difference.', { size: 9, font: f.italic, color: SOFT });
  if (ur || both) await w.textAuto(UR.statementFooter, { size: 9, color: SOFT, align: ur ? 'right' : 'left' });
  if (ur) await numberPagesUrdu(w);
  else numberPages(doc, f.regular);
  await brandFooter(doc);
  return doc.save();
}

export interface InvoicePdfInput {
  chamberName: string;
  tagline?: string;
  contact?: string;
  logo?: string;
  clientName: string;
  invoiceNo: string;
  /** Day keys. */
  date: string;
  dueDate?: string;
  lines: InvoiceLine[];
  /** Percent; 0 or missing for a chamber not registered for sales tax. */
  taxRate?: number;
  /** Money already received to take off the total. */
  less?: number;
  taxName?: string;
  ntn?: string;
  strn?: string;
  /** Bank account or other payment details, may span lines. */
  payTo?: string;
  lang?: PdfLang;
}

/** An invoice to a client: fees still due, billed hours and expenses, with sales tax where the chamber is registered. */
export async function invoicePdf(s: InvoicePdfInput, opts: PdfBuildOpts = {}): Promise<Uint8Array> {
  const lang = s.lang ?? 'en';
  const ur = lang === 'ur';
  const both = lang === 'both';
  const L = (en: string, u: string) => pick(lang, en, u);
  const money = ur ? rupeesUrdu : rupees;
  const date = (iso: string) => (ur ? formatPkUrdu(iso) : both ? `${formatPk(iso)}\n${formatPkUrdu(iso)}` : formatPk(iso));
  const t = invoiceTotals(s.lines, s.taxRate, s.less);
  const taxed = t.tax > 0;
  const doc = await PDFDocument.create();
  doc.setTitle(`Invoice ${s.invoiceNo} - ${s.clientName}`);
  const f = await times(doc);
  const w = new Writer(doc, f, undefined, A4, opts.renderer);
  await drawLogo(w, s.logo);
  await w.textAuto(s.chamberName, { size: 18, font: f.bold, align: 'center' });
  const tagline = ur && (!s.tagline || s.tagline === DEFAULT_TAGLINE) ? UR.tagline : s.tagline || DEFAULT_TAGLINE;
  await w.textAuto(tagline, { size: 10, font: f.italic, color: SOFT, align: 'center', gap: s.contact ? 2 : 6 });
  if (s.contact) await w.textAuto(s.contact, { size: 9, color: SOFT, align: 'center', gap: 6 });
  if (!ur) w.text(taxed ? 'TAX INVOICE' : 'INVOICE', { size: 12, font: f.bold, color: BRONZE, align: 'center', gap: both ? 0 : 6 });
  if (ur || both) await w.textAuto(taxed ? UR.taxInvoice : UR.invoice, { size: 12, font: f.bold, color: BRONZE, align: 'center', gap: 6 });
  w.rule(BRONZE, 1.2);
  const rtlOpt = { rtl: ur };
  const meta: [PairLabel, string][] = [
    [L('Invoice No.', UR.invoiceNo), s.invoiceNo],
    [L('Date', UR.invoiceDate), date(s.date)],
  ];
  if (s.dueDate) meta.push([L('Due by', UR.dueDate), date(s.dueDate)]);
  meta.push([L('Client', UR.client), s.clientName]);
  if (s.ntn) meta.push([L('Chamber NTN', UR.ntn), s.ntn]);
  if (s.strn) meta.push([L('Chamber STRN', UR.strn), s.strn]);
  await w.pairsAuto(meta, 130, rtlOpt);
  w.y -= 8;

  // Lines: what, then the amount in a column of its own.
  const amountW = 110;
  const descW = w.width - amountW - 10;
  const row = async (desc: string, amount: string, o: { bold?: boolean; size?: number } = {}) => {
    const size = o.size ?? 10.5;
    const font = o.bold ? f.bold : undefined;
    const d = await w.block(desc, { width: descW, size, font, bold: o.bold, align: ur ? 'right' : 'left' });
    const a = await w.block(amount, { width: amountW, size, font, bold: o.bold, align: ur ? 'left' : 'right' });
    const h = Math.max(d.height, a.height);
    w.ensure(h + 4);
    if (ur) {
      a.draw(w.margin.left, w.y);
      d.draw(w.margin.left + amountW + 10, w.y);
    } else {
      d.draw(w.margin.left, w.y);
      a.draw(w.margin.left + descW + 10, w.y);
    }
    w.y -= h + 4;
  };
  const label = (en: string, u: string) => (ur ? u : both ? `${en} / ${u}` : en);
  await row(label('Description', UR.description), label('Amount', UR.amount), { bold: true });
  w.rule();
  for (const l of s.lines) {
    const caseRef = `${l.caseTitle}${l.caseNo ? ` (${l.caseNo})` : ''}`;
    let what: string;
    if (l.kind === 'fee') what = `${label('Professional fee', UR.professionalFee)}: ${caseRef}`;
    else if (l.kind === 'hours') {
      const h = Math.floor((l.minutes ?? 0) / 60);
      const m = (l.minutes ?? 0) % 60;
      const time = ur ? `${h} گھنٹے ${m} منٹ` : `${h} h ${m} min`;
      what = `${label('Work', UR.workHours)} (${time}): ${caseRef}`;
    } else {
      const [kind, day] = (l.detail ?? '').split('|');
      const KIND_UR: Record<string, string> = { 'Court fee': 'کورٹ فیس', 'Stamp paper': 'اسٹامپ پیپر', Photocopies: 'فوٹو کاپیاں', 'Certified copy': 'مصدقہ نقل', Travel: 'سفر', Munshi: 'منشی', Other: 'دیگر' };
      const name = kind.split(': ')[0];
      const mode = ur && KIND_UR[name] ? kind.replace(name, KIND_UR[name]) : kind;
      what = `${label('Expense', UR.expense)}: ${mode}${day ? `, ${ur ? formatPkUrdu(day) : formatPk(day)}` : ''} (${caseRef})`;
    }
    await row(ur ? rtl(what) : what, money(l.amount));
  }
  w.rule();
  if (taxed) {
    await row(label('Fees and work', UR.subtotal), money(t.taxable));
    const name = s.taxName || 'Sales tax on services';
    await row(`${ur ? UR.salesTax : name} @ ${s.taxRate}%`, money(t.tax));
    if (t.untaxed) await row(label('Expenses (at cost, no tax)', UR.expense), money(t.untaxed));
  }
  if (t.less) {
    await row(label('Total', UR.total), money(t.total + t.less));
    await row(label('Less: already received', UR.lessReceived), money(t.less));
  }
  await row(label('Amount due', UR.amountDue), money(t.total), { bold: true, size: 12 });
  if (!ur) w.text(amountInWords(t.total), { size: 9.5, font: f.italic, color: SOFT, align: 'right', gap: both ? 0 : 4 });
  if (ur || both) await w.textAuto(amountInWordsUrdu(t.total), { size: 9.5, color: SOFT, align: ur ? 'left' : 'right', gap: 4 });
  if (s.payTo) {
    w.y -= 10;
    if (!ur) w.text('Payment details', { size: 11, font: f.bold, gap: both ? 0 : 2 });
    if (ur || both) await w.textAuto(UR.payTo, { size: 11, font: f.bold, align: ur ? 'right' : 'left', gap: 2 });
    await w.textAuto(s.payTo, { size: 10.5, align: ur ? 'right' : 'left', gap: 4 });
  }
  w.y -= 12;
  if (!ur) w.text('Computer generated by Wakeel Pro. Please tell the chamber about any difference.', { size: 9, font: f.italic, color: SOFT });
  if (ur || both) await w.textAuto(UR.invoiceFooter, { size: 9, color: SOFT, align: ur ? 'right' : 'left' });
  if (ur) await numberPagesUrdu(w);
  else numberPages(doc, f.regular);
  await brandFooter(doc);
  return doc.save();
}
