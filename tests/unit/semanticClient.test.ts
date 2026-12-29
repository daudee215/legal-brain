import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeWorker {
  static all: FakeWorker[] = [];
  sent: { type: string; reqId?: number }[] = [];
  terminate = vi.fn();
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(m: { type: string; reqId?: number }) {
    this.sent.push(m);
  }
  say(data: unknown) {
    this.onmessage?.({ data });
  }
}

beforeEach(() => {
  vi.resetModules();
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => vi.unstubAllGlobals());
const client = () => import('../../src/lib/semantic/client');

describe('stopping the Smart search download', () => {
  it('ends the worker, answers everyone who was waiting, and can start again', async () => {
    const { cancelSmartSearch, getSmartState, prepareSmartSearch, semanticSearch } = await client();
    const waiting = semanticSearch('caselaw', 'bail');
    const [w] = FakeWorker.all;
    w.say({ type: 'progress', loaded: 10, total: 100 });
    expect(getSmartState()).toMatchObject({ status: 'loading', loaded: 10 });

    cancelSmartSearch();
    expect(w.terminate).toHaveBeenCalled();
    expect(getSmartState()).toEqual({ status: 'idle', loaded: 0, total: 0 });
    expect(await waiting).toBeNull(); // not left hanging

    w.say({ type: 'ready' }); // a message that was already on its way
    expect(getSmartState().status).toBe('idle');

    const again = prepareSmartSearch();
    expect(FakeWorker.all).toHaveLength(2);
    FakeWorker.all[1].say({ type: 'ready' });
    expect(await again).toBe(true);
  });

  it('leaves a model that is ready alone', async () => {
    const { cancelSmartSearch, getSmartState, prepareSmartSearch } = await client();
    const p = prepareSmartSearch();
    FakeWorker.all[0].say({ type: 'ready' });
    await p;
    cancelSmartSearch();
    expect(FakeWorker.all[0].terminate).not.toHaveBeenCalled();
    expect(getSmartState().status).toBe('ready');
  });
});
