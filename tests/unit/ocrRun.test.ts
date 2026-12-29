import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Options = { logger: (m: { status: string; progress: number }) => void; errorHandler?: (e: unknown) => void };
const lib = vi.hoisted(() => ({ createWorker: (() => {}) as unknown as (...a: unknown[]) => Promise<unknown> }));
vi.mock('tesseract.js', () => ({ createWorker: (...a: unknown[]) => lib.createWorker(...a) }));

import { startOcr } from '../../src/lib/ocrRun';

/** The browser's own Worker, which the library starts and keeps to itself until it is ready. */
const alive = new Set<object>();
class FakeWorker {
  constructor() {
    alive.add(this);
  }
  terminate() {
    alive.delete(this);
  }
}
const image = new Blob(['x']);

beforeEach(() => {
  alive.clear();
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('startOcr', () => {
  it('gives back the text and ends the worker', async () => {
    lib.createWorker = async () => {
      const w = new Worker('x');
      return { recognize: async () => ({ data: { text: 'Adjourned to 10.01.2027' } }), terminate: async () => w.terminate() };
    };
    await expect(startOcr(image, () => {}).promise).resolves.toBe('Adjourned to 10.01.2027');
    await vi.waitFor(() => expect(alive.size).toBe(0));
    expect(globalThis.Worker).toBe(FakeWorker);
  });

  // tesseract.js never settles createWorker when the language file fails: it only calls errorHandler.
  it('fails, and ends the worker, when the language file does not download', async () => {
    lib.createWorker = (_l, _o, opts) => {
      new Worker('x');
      setTimeout(() => (opts as Options).errorHandler?.('Error: Network error while fetching eng.traineddata.gz'), 5);
      return new Promise(() => {});
    };
    await expect(startOcr(image, () => {}).promise).rejects.toThrow(/Network error/);
    expect(alive.size).toBe(0);
  });

  it('gives up when nothing has moved for a long time, but not while the download is moving', async () => {
    vi.useFakeTimers();
    let log: Options['logger'] = () => {};
    lib.createWorker = (_l, _o, opts) => {
      new Worker('x');
      log = (opts as Options).logger;
      return new Promise(() => {});
    };
    const done = vi.fn();
    startOcr(image, () => {}).promise.catch(done);
    await vi.waitFor(() => expect(alive.size).toBe(1));
    for (let i = 1; i <= 5; i++) {
      await vi.advanceTimersByTimeAsync(120_000);
      log({ status: 'loading language traineddata', progress: i / 10 });
    }
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(240_000);
    expect(done).toHaveBeenCalledTimes(1);
    expect(alive.size).toBe(0);
  });

  it('Stop ends a worker that is still getting ready', async () => {
    lib.createWorker = () => {
      new Worker('x');
      return new Promise(() => {});
    };
    const job = startOcr(image, () => {});
    await vi.waitFor(() => expect(alive.size).toBe(1));
    job.cancel();
    await expect(job.promise).rejects.toThrow('cancelled');
    await vi.waitFor(() => expect(alive.size).toBe(0));
  });
});
