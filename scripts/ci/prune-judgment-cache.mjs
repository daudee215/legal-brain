/**
 * Remove from a judgment cache the PDFs whose judgment is already in the library, so the cache the scheduled
 * refresh keeps between runs stays small. What is left are PDFs that could not be imported (scanned, no text):
 * keeping them stops the next run downloading them again.
 *
 *   node scripts/ci/prune-judgment-cache.mjs <court> <cache-dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Cache file names ("123.pdf", "123.html") of judgments the index holds. */
export function prunable(files, court, ids) {
  return files.filter((f) => {
    const n = f.match(/^(\d+)\.(?:pdf|html)$/)?.[1];
    return n !== undefined && ids.has(`${court}-${n}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [court, dir] = process.argv.slice(2);
  if (!court || !dir) throw new Error('Usage: node scripts/ci/prune-judgment-cache.mjs <court> <cache-dir>');
  const pdfDir = path.join(dir, 'pdf');
  const indexFile = path.join('public', 'caselaw', court, 'index.json');
  if (fs.existsSync(pdfDir) && fs.existsSync(indexFile)) {
    const ids = new Set(JSON.parse(fs.readFileSync(indexFile, 'utf8')).map((j) => j.id));
    const files = fs.readdirSync(pdfDir);
    const gone = prunable(files, court, ids);
    for (const f of gone) fs.rmSync(path.join(pdfDir, f));
    console.log(`${court}: cache keeps ${files.length - gone.length} file(s) not in the library, removed ${gone.length}`);
  }
}
