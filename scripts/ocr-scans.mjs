// Reads scanned judgments (PDFs that are only page images, with no text layer) with OCR, so they can be searched and
// read like the others. Uses the same tesseract.js engine and English model the app uses for photos, offline.
//
//   node scripts/ocr-scans.mjs phc                 every cached PDF of the court that has no readable text
//   node scripts/ocr-scans.mjs phc --limit 5       a trial on the first five
//   node scripts/ocr-scans.mjs phc --jobs 12       twelve processes side by side
//   node scripts/ocr-scans.mjs phc --dir .cache/judgments/phc    another cache (the weekly refresh)
//   node scripts/ocr-scans.mjs ihc --ids 1448,178   only these, read again even if they were read or published before
//
// Writes .cache/<court>/ocr/<n>.txt (one line per OCR line). Files already there are skipped (except with --ids), so a
// run can be stopped and started again. high-court-import.mjs uses these when the PDF itself has no text, and marks the
// judgment `ocr`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WASM_DIR = `${path.join(root, 'node_modules', 'pdfjs-dist', 'wasm').replace(/\\/g, '/')}/`;
const MODEL_DIR = path.join(root, 'public', 'ocr', 'lang');
/** Pages are drawn about 2,200 pixels wide (around 260 dpi for A4): enough for the engine, not so large it slows. */
const TARGET_WIDTH = 2200;
/** The longest scan so far has 173 pages. A longer one than this is cut, and the run says so. */
export const MAX_PAGES = 300;
/** A judgment's number as the listings give it; it becomes a file name. */
const NUMBER = /^[a-z0-9][a-z0-9-]*$/;

/**
 * One OCR line tidied for reading. Stamps, margin shadows and speckle come out as short low-confidence marks at
 * the ends of a line ('Co : Haroon Ur Rashid and others oo'): those are trimmed from both ends, never from the
 * middle. A line left with no real word, or read with little confidence overall, is dropped.
 */
/** Short words that really do begin and end lines of a judgment, kept even when read with little confidence. */
const SHORT_WORDS = new Set('an and the of to in on at by for or nor is be as it he his her him no no. vs vs. mr mr. ms. dr. not was are has had any all but who its may per act art art. sec s. j. cj ii iii iv vi crl cr. c.r w.p rfa'.split(' '));
export function cleanLine(words) {
  const noise = (w) => !/[\p{L}\d]/u.test(w.text) || w.confidence < 20 || (w.confidence < 50 && w.text.length <= 3 && !SHORT_WORDS.has(w.text.toLowerCase().replace(/[,;:]$/, '')));
  let i = 0;
  let j = words.length;
  while (i < j && noise(words[i])) i++;
  while (j > i && noise(words[j - 1])) j--;
  const kept = words.slice(i, j);
  if (!kept.some((w) => /\p{L}{3}/u.test(w.text))) return '';
  const mean = kept.reduce((sum, w) => sum + w.confidence, 0) / kept.length;
  return mean < 40 ? '' : kept.map((w) => w.text).join(' ');
}

/** The pages of a PDF drawn one at a time (each yields its picture), so a long judgment never holds every page in memory. */
export async function* pagesOf(file, getDocument, createCanvas) {
  // wasmUrl: the JBIG2 and JPEG 2000 decoders, which most scanner PDFs need; without them the pages draw blank.
  const task = getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0, isEvalSupported: false, wasmUrl: WASM_DIR });
  const doc = await task.promise;
  if (doc.numPages > MAX_PAGES) console.warn(`${path.basename(file)}: only the first ${MAX_PAGES} of ${doc.numPages} pages are read`);
  for (let p = 1; p <= Math.min(doc.numPages, MAX_PAGES); p++) {
    const page = await doc.getPage(p);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(4, TARGET_WIDTH / base.width) });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, canvas, viewport }).promise;
    page.cleanup();
    yield canvas.toBuffer('image/png');
  }
  await task.destroy();
}

async function run(court, dir, ids) {
  const { getDocument } = await import(pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
  const { createCanvas } = await import('@napi-rs/canvas');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, { langPath: MODEL_DIR, gzip: true, cachePath: path.join(root, '.cache', 'ocr-model') });
  const outDir = path.join(dir, 'ocr');
  fs.mkdirSync(outDir, { recursive: true });
  let done = 0;
  for (const n of ids) {
    const target = path.join(outDir, `${n}.txt`);
    if (fs.existsSync(target)) continue;
    try {
      const lines = [];
      for await (const png of pagesOf(path.join(dir, 'pdf', `${n}.pdf`), getDocument, createCanvas)) {
        const { data } = await worker.recognize(png, {}, { blocks: true, text: false });
        for (const block of data.blocks ?? []) {
          for (const para of block.paragraphs) lines.push(...para.lines.map((line) => cleanLine(line.words)).filter(Boolean));
        }
      }
      fs.writeFileSync(`${target}.tmp`, lines.join('\n'));
      fs.renameSync(`${target}.tmp`, target);
    } catch (error) {
      console.warn(`${court}-${n}: ${error.message}`);
    }
    if (++done % 10 === 0) console.log(`${done} of ${ids.length}`);
  }
  await worker.terminate();
}

/**
 * The cached PDFs of a court that the importer would pass over: in the listing and on disk, not yet published, and
 * with no readable text layer (scans). The weekly refresh caches only new judgments, most of them with text.
 */
async function scanned(court, dir) {
  const { getDocument } = await import(pathToFileURL(path.join(root, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href);
  const { pdfText } = await import(pathToFileURL(path.join(root, 'scripts', 'import-shc-judgments.mjs')).href);
  const { readable } = await import(pathToFileURL(path.join(root, 'scripts', 'high-court-import.mjs')).href);
  const listing = JSON.parse(fs.readFileSync(path.join(dir, 'listing.json'), 'utf8'));
  let published = new Set();
  try {
    published = new Set(JSON.parse(fs.readFileSync(path.join(root, 'public', 'caselaw', court, 'index.json'), 'utf8')).map((row) => row.id));
  } catch {
    // a court with nothing published yet
  }
  const ids = [];
  for (const { n } of listing) {
    const file = path.join(dir, 'pdf', `${n}.pdf`);
    if (typeof n !== 'string' || !NUMBER.test(n) || published.has(`${court}-${n}`) || !fs.existsSync(file)) continue;
    const text = await pdfText(file, getDocument).then((lines) => lines.join('\n'), () => '');
    if (!readable(text)) ids.push(n);
  }
  return ids;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [court, ...flags] = process.argv.slice(2);
  const flag = (name) => (flags.includes(name) ? flags[flags.indexOf(name) + 1] : undefined);
  if (!/^[a-z]{2,5}$/.test(court ?? '')) {
    console.error('usage: node scripts/ocr-scans.mjs <court> [--dir .cache/<court>] [--limit n] [--jobs n] [--ids n,n]');
    process.exit(1);
  }
  const dir = path.resolve(flags.includes('--dir') ? flag('--dir') : path.join(root, '.cache', court));
  const listFile = path.join(dir, 'ocr-ids.json');
  if (flags.includes('--shard')) {
    const [k, of] = flag('--shard').split('/').map(Number);
    await run(court, dir, JSON.parse(fs.readFileSync(listFile, 'utf8')).filter((_, i) => i % of === k));
  } else {
    const again = flag('--ids')?.split(',').filter((n) => NUMBER.test(n));
    for (const n of again ?? []) fs.rmSync(path.join(dir, 'ocr', `${n}.txt`), { force: true });
    let ids = again ?? (await scanned(court, dir));
    // The limit counts only scans not yet read, so each run moves on to new ones.
    if (flags.includes('--limit')) ids = ids.filter((n) => !fs.existsSync(path.join(dir, 'ocr', `${n}.txt`))).slice(0, Number(flag('--limit')));
    fs.writeFileSync(listFile, JSON.stringify(ids));
    const jobs = Math.max(1, Math.min(ids.length, Number(flag('--jobs') ?? 1)));
    console.log(`${court}: ${ids.length} scanned judgments, ${jobs} job(s)`);
    await Promise.all(Array.from({ length: ids.length ? jobs : 0 }, (_, k) => new Promise((resolve) => {
      spawn(process.execPath, [fileURLToPath(import.meta.url), court, '--dir', dir, '--shard', `${k}/${jobs}`], { stdio: 'inherit' }).on('exit', resolve);
    })));
    const have = ids.filter((n) => fs.existsSync(path.join(dir, 'ocr', `${n}.txt`))).length;
    console.log(`${court}: OCR text for ${have} of ${ids.length}`);
  }
}
