// Copies the OCR (tesseract.js) worker and engine from node_modules into public/ocr before each build,
// so scanning a photo never fetches code from a CDN. The English model (public/ocr/lang) is committed.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const out = 'public/ocr';
mkdirSync(join(out, 'core'), { recursive: true });
copyFileSync(join(dirname(require.resolve('tesseract.js/package.json')), 'dist/worker.min.js'), join(out, 'worker.min.js'));
const core = dirname(require.resolve('tesseract.js-core/package.json'));
// oem 1 (LSTM only) picks one of these by what the browser supports.
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
  copyFileSync(join(core, f), join(out, 'core', f));
}
console.log('OCR files copied to public/ocr');
