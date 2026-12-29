/**
 * Turning a lawyer's own draft into a fill-in template (Drafting → "Upload your template").
 *
 *  1. Read the file: a Word .docx (unzipped and read here in the browser, nothing is sent anywhere) or a
 *     plain .txt. Only the words come across: fonts, bold, tables and page layout are not kept.
 *  2. Find the blanks: `{{key}}`, `[Name of petitioner]`, and runs of underscores or dots (`______`, `........`).
 *     Each becomes a field the lawyer can rename, merge with another, or remove (the blank goes back as it was).
 *  3. The lawyer can also turn any other text into a field ("Make this a field").
 *  4. The result is an ordinary DraftTemplate: fields + a body with `{{key}}` where the values go.
 *
 * Pure functions only (plus the file reading): no storage, no React.
 */
import type { DraftTemplate, TemplateField } from '../types';

/** A field while the template is being reviewed: `orig` is the text it replaced, put back if it is removed. */
export interface ReviewField extends TemplateField {
  orig?: string;
}
export interface ReviewState {
  /** The draft text with `{{key}}` where each field goes. */
  body: string;
  fields: ReviewField[];
}

export const MAX_TEMPLATE_CHARS = 200_000;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// ── Reading files ─────────────────────────────────────────────────────────────

/** Tidy text from any source so it fills, prints and exports cleanly. */
export function cleanText(s: string): string {
  return s
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[​‌‍⁠﻿­]/g, (c) => (c === '‌' || c === '‍' ? c : ''))
    .replace(/\t/g, '    ')
    .replace(/[   ]/g, ' ')
    .replace(/[ ]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .replace(/^\n+/, '')
    .replace(/\s+$/, '');
}

const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open Word files. Save the draft as .txt, or paste the text.');
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer
    .write(data as Uint8Array<ArrayBuffer>)
    .then(() => writer.close())
    .catch(() => {}); // a bad stream fails the read below
  const reader = ds.readable.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The files inside a .zip (a .docx is one), by name. Only the names asked for are unpacked. */
export async function unzip(bytes: Uint8Array, want: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  // End of central directory: the last 22+ bytes, found by its signature.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (u32(bytes, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip');
  const count = u16(bytes, eocd + 10);
  let p = u32(bytes, eocd + 16);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (u32(bytes, p) !== 0x02014b50) throw new Error('not a zip');
    const method = u16(bytes, p + 10);
    const size = u32(bytes, p + 20);
    const nameLen = u16(bytes, p + 28);
    const extraLen = u16(bytes, p + 30);
    const commentLen = u16(bytes, p + 32);
    const local = u32(bytes, p + 42);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    if (u32(bytes, local) !== 0x04034b50) throw new Error('not a zip');
    const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28);
    const raw = bytes.subarray(start, start + size);
    if (method === 0) out.set(name, raw.slice());
    else if (method === 8) out.set(name, await inflateRaw(raw));
    else throw new Error('unsupported zip');
  }
  return out;
}

function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    const code = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : m;
  });
}

const attr = (tag: string, name: string) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];

/** List numbering from word/numbering.xml: numId → level → number format (decimal, lowerLetter, bullet …). */
function readNumbering(xml: string): Map<string, Map<number, string>> {
  const abstract = new Map<string, Map<number, string>>();
  for (const m of xml.matchAll(/<w:abstractNum\b([^>]*)>([\s\S]*?)<\/w:abstractNum>/g)) {
    const id = attr(m[1], 'w:abstractNumId');
    if (!id) continue;
    const lv = new Map<number, string>();
    for (const l of m[2].matchAll(/<w:lvl\b([^>]*)>([\s\S]*?)<\/w:lvl>/g)) {
      const fmt = l[2].match(/<w:numFmt\b[^>]*w:val="([^"]*)"/)?.[1] ?? 'decimal';
      lv.set(Number(attr(l[1], 'w:ilvl') ?? 0), fmt);
    }
    abstract.set(id, lv);
  }
  const out = new Map<string, Map<number, string>>();
  for (const m of xml.matchAll(/<w:num\b([^>]*)>([\s\S]*?)<\/w:num>/g)) {
    const id = attr(m[1], 'w:numId');
    const abs = m[2].match(/<w:abstractNumId\b[^>]*w:val="([^"]*)"/)?.[1];
    if (id && abs && abstract.has(abs)) out.set(id, abstract.get(abs)!);
  }
  return out;
}

function roman(n: number): string {
  const r: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let s = '';
  for (const [v, l] of r) while (n >= v) ((s += l), (n -= v));
  return s;
}
function letters(n: number): string {
  let s = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(97 + ((n - 1) % 26)) + s;
  return s;
}
function marker(fmt: string, n: number): string {
  switch (fmt) {
    case 'bullet':
      return '•';
    case 'none':
      return '';
    case 'lowerLetter':
      return `(${letters(n)})`;
    case 'upperLetter':
      return `${letters(n).toUpperCase()}.`;
    case 'lowerRoman':
      return `(${roman(n)})`;
    case 'upperRoman':
      return `${roman(n).toUpperCase()}.`;
    default:
      return `${n}.`;
  }
}

/**
 * Text boxes sit inside the paragraph they are attached to. Move each box's paragraphs to just after that
 * paragraph, and drop the second copy Word keeps for old versions (mc:Fallback), so no words are lost or doubled.
 */
function liftTextBoxes(xml: string): string {
  // One level per open text box or fallback: its text so far, and the boxes waiting for its paragraph to end.
  const levels = [{ out: '', boxes: '' }];
  let at = 0;
  for (const m of xml.matchAll(/<(\/?)(w:p|w:txbxContent|mc:Fallback)(?=[\s/>])[^>]*>/g)) {
    const [tag, close, name] = m;
    const top = levels[levels.length - 1];
    top.out += xml.slice(at, m.index);
    at = m.index + tag.length;
    if (name === 'w:p') {
      top.out += tag;
      if (!close) continue;
      top.out += top.boxes;
      top.boxes = '';
    } else if (!close) {
      if (!tag.endsWith('/>')) levels.push({ out: '', boxes: '' });
    } else if (levels.length > 1) {
      levels.pop();
      if (name === 'w:txbxContent') levels[levels.length - 1].boxes += top.out + top.boxes;
    }
  }
  levels[levels.length - 1].out += xml.slice(at);
  return levels.map((l) => l.out + l.boxes).join('');
}

/** The words of word/document.xml, one line per paragraph, with list numbers written out. */
export function docxXmlToText(xml: string, numberingXml = ''): string {
  const numbering = readNumbering(numberingXml);
  const counters = new Map<string, number[]>();
  // w:tabs holds the paragraph's tab stops (layout), not tabs that were typed.
  const body = liftTextBoxes((xml.match(/<w:body\b[^>]*>([\s\S]*)<\/w:body>/)?.[1] ?? xml).replace(/<w:tabs>[\s\S]*?<\/w:tabs>/g, ''));
  const lines: string[] = [];
  for (const p of body.matchAll(/<w:p\b[^>]*?(?:\/>|>([\s\S]*?)<\/w:p>)/g)) {
    const inner = p[1] ?? '';
    let prefix = '';
    const numPr = inner.match(/<w:numPr>([\s\S]*?)<\/w:numPr>/)?.[1];
    if (numPr) {
      const numId = numPr.match(/<w:numId\b[^>]*w:val="([^"]*)"/)?.[1] ?? '';
      const ilvl = Number(numPr.match(/<w:ilvl\b[^>]*w:val="([^"]*)"/)?.[1] ?? 0);
      if (numId && numId !== '0') {
        const c = counters.get(numId) ?? [];
        c[ilvl] = (c[ilvl] ?? 0) + 1;
        c.length = ilvl + 1; // a new item resets the deeper levels
        counters.set(numId, c);
        const m = marker(numbering.get(numId)?.get(ilvl) ?? 'decimal', c[ilvl]);
        if (m) prefix = `${'    '.repeat(ilvl)}${m} `;
      }
    }
    let text = '';
    // Runs in order: text, tabs and line breaks. Deleted text (w:delText) and field codes (w:instrText) are skipped.
    for (const t of inner.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr|noBreakHyphen)\b[^>]*\/>/g)) {
      if (t[2] === 'tab') text += '\t';
      else if (t[2] === 'br' || t[2] === 'cr') text += '\n';
      else if (t[2] === 'noBreakHyphen') text += '-';
      else text += decodeXml(t[1] ?? '');
    }
    lines.push(prefix + text);
  }
  return lines.join('\n');
}

/** The text of a Word .docx file. Throws a message a lawyer can act on when it cannot be read. */
export async function docxToText(bytes: Uint8Array): Promise<string> {
  let files: Map<string, Uint8Array>;
  try {
    files = await unzip(bytes, (n) => n === 'word/document.xml' || n === 'word/numbering.xml');
  } catch (e) {
    if (e instanceof Error && /browser/.test(e.message)) throw e;
    throw new Error('This file could not be read as a Word document. Save it again as .docx, or paste the text.');
  }
  const doc = files.get('word/document.xml');
  if (!doc) throw new Error('This file could not be read as a Word document. Save it again as .docx, or paste the text.');
  const dec = new TextDecoder();
  const num = files.get('word/numbering.xml');
  return docxXmlToText(dec.decode(doc), num ? dec.decode(num) : '');
}

/** Plain text in UTF-8 (or UTF-16, as Notepad sometimes saves). */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  return new TextDecoder().decode(bytes);
}

/** The text of an uploaded draft (.docx or .txt). */
export async function fileToText(file: { name: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<string> {
  const name = file.name.toLowerCase();
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('This file is too large. Drafts up to 10 MB can be uploaded.');
  if (name.endsWith('.doc') || name.endsWith('.rtf') || name.endsWith('.pdf')) {
    throw new Error('Only Word .docx and .txt files can be read. Open the draft in Word and save it as .docx, or paste the text.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (name.endsWith('.docx') || isZip) return cleanText(await docxToText(bytes));
  if (name.endsWith('.txt') || name.endsWith('.text') || !name.includes('.')) return cleanText(decodeText(bytes));
  throw new Error('Only Word .docx and .txt files can be read. Open the draft in Word and save it as .docx, or paste the text.');
}

// ── Finding the blanks ───────────────────────────────────────────────────────

/** A field key from its label: lowercase letters, digits and underscores, unique among `taken`. */
export function keyFor(label: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base =
    label
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40)
      .replace(/_+$/, '') || 'field';
  let key = base;
  for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
  return key;
}

/** "petitioner_name" → "Petitioner name". */
export function labelFromKey(key: string): string {
  const s = key.replace(/[_.-]+/g, ' ').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : key;
}

/** A sensible kind of input for a label: long text for grounds and facts, otherwise one line. */
export function typeFor(label: string): TemplateField['type'] {
  return /\b(grounds?|facts?|prayer|details?|reasons?|averments?|brief|narrative|particulars)\b/i.test(label) ? 'textarea' : 'text';
}

const PLACEHOLDER = /\{\{\s*([\w.-]+)\s*\}\}/g;
/** Square brackets with a few words inside — `[Name of petitioner]` — but not `[2019]`, `[1]` or `[ ]`. */
const BRACKET = /\[([^\[\]\n{}]{2,80})\]/g;
/** A blank to write in: 3+ underscores, 4+ dots, or 2+ ellipsis characters (spaces between are allowed). */
const BLANK = /_{3,}(?:[ ]?_{3,})*|\.{4,}(?:[ ]?\.{2,})*|…{2,}/g;

function bracketLabel(inner: string): string | null {
  const s = inner.trim().replace(/\s+/g, ' ');
  if (!/\p{L}/u.test(s)) return null; // [2019], [1], [ ]
  if (/^(sic|emphasis added|ibid|supra)$/i.test(s)) return null;
  return s;
}

/** Words after a row of dots that show it is a leader to a party's title ("Ali ......... Petitioner"), not a blank. */
const PARTY = /^\s*(petitioners?|respondents?|plaintiffs?|defendants?|appellants?|applicants?|accused|complainants?|opponents?|claimants?|objectors?)\b/i;

function cleanWords(s: string): string {
  return s
    .replace(PLACEHOLDER, ' ')
    .replace(BRACKET, ' ')
    .replace(BLANK, ' ')
    .replace(/[^\p{L}\p{N}.&/' -]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * A label for a blank from the words just before it on its line — since the previous blank — or, at the
 * start of a line, the words just after it ("______ Petitioner" → "Petitioner").
 */
function blankLabel(line: string, from: number, at: number, len: number, to: number): string {
  const clean = cleanWords;
  const before = clean(line.slice(from, at)).split(' ').filter(Boolean);
  const pick = (words: string[]) =>
    words
      .join(' ')
      .replace(/^[.\s'&/-]+|[\s'&/-]+$/g, '')
      .replace(/\.$/, (m) => (/\b(No|Nos|Vol|Art|Sec|S)\.$/i.test(words.join(' ')) ? m : ''));
  const STOP = /^(and|or|&|the|a|an|at|on|in|by|with|to|for|from|that|is|was|dated?)$/i;
  const last = before.slice(-4);
  while (last.length > 1 && STOP.test(last[0])) last.shift();
  const fromBefore = pick(last);
  if (fromBefore && /\p{L}/u.test(fromBefore)) return fromBefore;
  const after = clean(line.slice(at + len, to)).split(' ').filter(Boolean);
  const fromAfter = pick(after.slice(0, 4));
  return fromAfter && /\p{L}/u.test(fromAfter) ? fromAfter : '';
}

/**
 * Find the blanks in a draft and turn each into a field. Existing `{{key}}` placeholders are kept;
 * the same `[bracketed text]` in several places is one field; every underscore or dot blank is its own
 * field (merge them in the review when they mean the same thing).
 */
export function detectFields(text: string): ReviewState {
  const fields: ReviewField[] = [];
  const keys = () => fields.map((f) => f.key);

  // 1. {{key}} already in the draft.
  for (const m of text.matchAll(PLACEHOLDER)) {
    if (fields.some((f) => f.key === m[1])) continue;
    const label = labelFromKey(m[1]);
    fields.push({ key: m[1], label, type: typeFor(label), orig: m[0] });
  }

  // 2 + 3. Brackets and blanks, line by line, left to right.
  const byBracket = new Map<string, string>();
  const blankCount = new Map<string, number>();
  let n = 0;
  const out = text
    .split('\n')
    .map((line) => {
      const hits: { at: number; len: number; kind: 'bracket' | 'blank'; inner?: string }[] = [];
      for (const m of line.matchAll(BRACKET)) hits.push({ at: m.index!, len: m[0].length, kind: 'bracket', inner: m[1] });
      for (const m of line.matchAll(BLANK)) {
        const at = m.index!;
        if (hits.some((h) => at < h.at + h.len && h.at < at + m[0].length)) continue;
        hits.push({ at, len: m[0].length, kind: 'blank' });
      }
      hits.sort((a, b) => a.at - b.at);
      let res = '';
      let pos = 0;
      for (const [i, h] of hits.entries()) {
        // Never inside an existing {{placeholder}}.
        const head = line.slice(0, h.at);
        if ((head.match(/\{\{/g)?.length ?? 0) > (head.match(/\}\}/g)?.length ?? 0)) continue;
        const orig = line.slice(h.at, h.at + h.len);
        let key: string | undefined;
        if (h.kind === 'bracket') {
          const label = bracketLabel(h.inner ?? '');
          if (!label) continue;
          const norm = label.toLowerCase();
          key = byBracket.get(norm);
          if (!key) {
            key = keyFor(label, keys());
            byBracket.set(norm, key);
            fields.push({ key, label, type: typeFor(label), orig });
          }
        } else {
          const to = hits[i + 1]?.at ?? line.length;
          const rest = line.slice(h.at + h.len, to);
          // "Ali Raza ......... Petitioner": dots leading to a party's title, not a blank.
          if (orig.startsWith('.') && PARTY.test(rest) && line.slice(0, h.at).trim()) continue;
          n += 1;
          const guess = blankLabel(line, pos, h.at, h.len, to) || `Blank ${n}`;
          const seen = (blankCount.get(guess.toLowerCase()) ?? 0) + 1;
          blankCount.set(guess.toLowerCase(), seen);
          const label = seen > 1 ? `${guess} (${seen})` : guess;
          key = keyFor(label, keys());
          fields.push({ key, label, type: typeFor(label), orig });
        }
        res += line.slice(pos, h.at) + `{{${key}}}`;
        pos = h.at + h.len;
      }
      return res + line.slice(pos);
    })
    .join('\n');

  return sortByUse({ body: out, fields });
}

/** Fields in the order they first appear in the body; fields no longer used are dropped. */
export function sortByUse(s: ReviewState): ReviewState {
  const order = [...s.body.matchAll(PLACEHOLDER)].map((m) => m[1]);
  const first = (k: string) => order.indexOf(k);
  return { body: s.body, fields: s.fields.filter((f) => first(f.key) >= 0).sort((a, b) => first(a.key) - first(b.key)) };
}

const tag = (key: string) => new RegExp(`\\{\\{\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}\\}`, 'g');

/** Give a field a new label (what the person filling it in sees). */
export function renameField(s: ReviewState, key: string, label: string): ReviewState {
  return { ...s, fields: s.fields.map((f) => (f.key === key ? { ...f, label } : f)) };
}

export function setFieldType(s: ReviewState, key: string, type: TemplateField['type']): ReviewState {
  return { ...s, fields: s.fields.map((f) => (f.key === key ? { ...f, type } : f)) };
}

/** Make `from` the same field as `into`: one value fills both places. */
export function mergeFields(s: ReviewState, from: string, into: string): ReviewState {
  if (from === into || !s.fields.some((f) => f.key === into)) return s;
  return sortByUse({ body: s.body.replace(tag(from), `{{${into}}}`), fields: s.fields.filter((f) => f.key !== from) });
}

/** Stop treating this as a field: the text it replaced goes back into the draft. */
export function removeField(s: ReviewState, key: string): ReviewState {
  const f = s.fields.find((x) => x.key === key);
  if (!f) return s;
  const back = f.orig ?? '______';
  return sortByUse({ body: s.body.replace(tag(key), () => back), fields: s.fields.filter((x) => x.key !== key) });
}

/**
 * Turn some text of the draft into a field. With `at` (where the person selected it) only that place
 * changes; with `all`, every place that exact text appears. Text inside a `{{field}}` is never touched.
 */
export function makeField(s: ReviewState, text: string, opts: { all?: boolean; at?: number; label?: string } = {}): ReviewState {
  const needle = text.trim();
  if (!needle) throw new Error('Select or type the text to turn into a field.');
  if (/\{\{|\}\}/.test(needle)) throw new Error('That text already contains a field. Select plain text only.');
  if (needle.includes('\n')) throw new Error('Select text on one line only.');
  const label = (opts.label ?? needle).trim().replace(/\s+/g, ' ').slice(0, 60);
  const key = keyFor(label, s.fields.map((f) => f.key));
  // Where each {{field}} sits, so a match inside one is skipped.
  const inside = [...s.body.matchAll(PLACEHOLDER)].map((m) => [m.index!, m.index! + m[0].length] as const);
  const free = (i: number) => !inside.some(([a, b]) => i < b && a < i + needle.length);
  const spots: number[] = [];
  if (!opts.all && opts.at !== undefined) {
    // The selection's own place; if the draft moved on since, the first match below.
    if (s.body.startsWith(needle, opts.at) && free(opts.at)) spots.push(opts.at);
  }
  if (!spots.length) {
    for (let i = s.body.indexOf(needle); i >= 0; i = s.body.indexOf(needle, i + needle.length)) {
      if (!free(i)) continue;
      spots.push(i);
      if (!opts.all) break;
    }
  }
  if (!spots.length) throw new Error('That text is not in the draft.');
  let body = s.body;
  for (const i of [...spots].reverse()) body = body.slice(0, i) + `{{${key}}}` + body.slice(i + needle.length);
  return sortByUse({ body, fields: [...s.fields, { key, label, type: typeFor(label), orig: needle }] });
}

/** Parts of the body for showing it: plain text, and the fields between. */
export function segments(body: string): ({ text: string; start: number } | { key: string; start: number })[] {
  const out: ({ text: string; start: number } | { key: string; start: number })[] = [];
  let pos = 0;
  for (const m of body.matchAll(PLACEHOLDER)) {
    if (m.index! > pos) out.push({ text: body.slice(pos, m.index), start: pos });
    out.push({ key: m[1], start: m.index! });
    pos = m.index! + m[0].length;
  }
  if (pos < body.length) out.push({ text: body.slice(pos), start: pos });
  return out;
}

/** Template fields for a body: every {{key}} has a field (kept labels where known), in order of first use. */
export function fieldsForBody(body: string, known: TemplateField[]): TemplateField[] {
  const out: TemplateField[] = [];
  for (const m of body.matchAll(PLACEHOLDER)) {
    if (out.some((f) => f.key === m[1])) continue;
    const k = known.find((f) => f.key === m[1]);
    out.push(k ? { key: k.key, label: k.label, type: k.type } : { key: m[1], label: labelFromKey(m[1]), type: typeFor(m[1]) });
  }
  return out;
}

/** The reviewed draft as the fields and body of a DraftTemplate (labels tidied, unused fields dropped). */
export function toTemplateParts(s: ReviewState): Pick<DraftTemplate, 'fields' | 'body'> {
  const body = s.body.replace(PLACEHOLDER, (_m, k: string) => `{{${k}}}`);
  if (!body.trim()) throw new Error('The draft is empty.');
  if (body.length > MAX_TEMPLATE_CHARS) throw new Error('This draft is too long for a template (200,000 characters at most).');
  const fields = fieldsForBody(
    body,
    s.fields.map((f) => ({ key: f.key, label: f.label.trim() || labelFromKey(f.key), type: f.type })),
  );
  return { fields, body };
}

/** Start reviewing a template that already exists (editing one of your own). */
export function reviewOf(t: Pick<DraftTemplate, 'fields' | 'body'>): ReviewState {
  return sortByUse({ body: t.body, fields: fieldsForBody(t.body, t.fields).map((f) => ({ ...f })) });
}
