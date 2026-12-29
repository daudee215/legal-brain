/**
 * Runs OCR (tesseract.js, English model) on one page image, in the browser.
 * The library is loaded with a dynamic import() only when `startOcr` is called, so it stays out of the
 * main bundle. Its worker, engine and English model are served from this site (public/ocr, see
 * scripts/copy-ocr.mjs), never from a CDN, and cached by the library (IndexedDB) after the first scan.
 */

export type OcrPhase = 'loading' | 'reading';

export interface OcrProgress {
  phase: OcrPhase;
  /** 0..1 within the phase */
  progress: number;
}

export interface OcrJob {
  /** Resolves with the recognised text; rejects with Error('cancelled') after cancel(), or another Error on failure. */
  promise: Promise<string>;
  cancel: () => void;
}

interface TesseractWorker {
  recognize: (image: Blob) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<unknown>;
}
interface TesseractModule {
  createWorker: (
    langs: string,
    oem: number,
    options: {
      logger: (m: { status: string; progress: number }) => void;
      errorHandler?: (e: unknown) => void;
      workerPath?: string;
      corePath?: string;
      langPath?: string;
    },
  ) => Promise<TesseractWorker>;
}

/** Give up when the reader has not moved at all for this long. Generous: its first download is about 10 MB. */
const STALL_MS = 3 * 60_000;

/**
 * The library hands over its worker only once it is ready, so one that never gets ready could not be ended.
 * It starts the browser's Worker straight away in `start`; note that one as it is made.
 */
function noteWorker<T>(start: () => T, note: (w: Worker) => void): T {
  const Native = globalThis.Worker;
  if (typeof Native !== 'function') return start();
  globalThis.Worker = class extends Native {
    constructor(...args: ConstructorParameters<typeof Worker>) {
      super(...args);
      note(this);
    }
  };
  try {
    return start();
  } finally {
    globalThis.Worker = Native;
  }
}

export function startOcr(image: Blob, onProgress: (p: OcrProgress) => void): OcrJob {
  let cancelled = false;
  const started: Worker[] = [];
  let worker: TesseractWorker | null = null;
  let rejectNow: (e: Error) => void = () => {};
  // The library never settles when, say, the language file does not download: it only reports it to errorHandler.
  let fail: (e: Error) => void = () => {};
  const failed = new Promise<never>((_, reject) => (fail = reject));
  failed.catch(() => {});
  let stall: ReturnType<typeof setTimeout> | undefined;
  const moving = () => {
    clearTimeout(stall);
    stall = setTimeout(() => fail(new Error('ocr-stalled')), STALL_MS);
  };

  const work = (async () => {
    const mod = (await import('tesseract.js')) as unknown as TesseractModule & { default?: TesseractModule };
    const createWorker = mod.createWorker ?? mod.default?.createWorker;
    if (!createWorker) throw new Error('ocr-unavailable');
    if (cancelled) throw new Error('cancelled');
    onProgress({ phase: 'loading', progress: 0 });
    moving();
    try {
      const starting = noteWorker(
        () =>
          createWorker('eng', 1, {
            workerPath: '/ocr/worker.min.js',
            corePath: '/ocr/core/',
            langPath: '/ocr/lang',
            logger: (m) => {
              if (cancelled) return;
              moving();
              onProgress({ phase: m.status === 'recognizing text' ? 'reading' : 'loading', progress: Math.max(0, Math.min(1, m.progress || 0)) });
            },
            errorHandler: (e) => fail(e instanceof Error ? e : new Error(String(e))),
          }),
        (w) => void started.push(w),
      );
      worker = await Promise.race([starting, failed]);
      const { data } = await Promise.race([worker.recognize(image), failed]);
      return data.text ?? '';
    } finally {
      clearTimeout(stall);
      if (worker) void worker.terminate().catch(() => {});
      else started.forEach((w) => w.terminate());
    }
  })();

  const promise = new Promise<string>((resolve, reject) => {
    rejectNow = reject;
    work.then(resolve, reject);
  });
  // a cancelled job's late failure must not surface as an unhandled rejection
  work.catch(() => {});

  return {
    promise,
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      rejectNow(new Error('cancelled'));
      fail(new Error('cancelled'));
    },
  };
}
