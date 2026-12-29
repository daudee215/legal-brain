// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { joinParts, partKey } from '../../src/lib/semantic/parts';

const URL_ = 'https://site.test/search/model/m/onnx/model.onnx';
const PARTS = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5]), new Uint8Array([6])];

/** The Cache API, in memory. Like the real one, it keeps nothing of an answer that was cut off. */
function memoryCache() {
  const kept = new Map<string, Uint8Array>();
  return {
    kept,
    match: async (k: RequestInfo | URL) => (kept.has(String(k)) ? new Response(kept.get(String(k)) as BodyInit) : undefined),
    put: async (k: RequestInfo | URL, r: Response) => void kept.set(String(k), new Uint8Array(await r.arrayBuffer())),
    delete: async (k: RequestInfo | URL) => kept.delete(String(k)),
  };
}
const file = { url: URL_, parts: 3, revision: 'r1' };
const read = async (s: ReadableStream<Uint8Array>) => [...new Uint8Array(await new Response(s).arrayBuffer())];

describe('a model file in parts', () => {
  it('goes on from the parts that arrived before the connection dropped', async () => {
    const cache = memoryCache();
    let asked: number[] = [];
    let down = true;
    const fetchImpl = async (url: string) => {
      const n = Number(url.slice(-3));
      asked.push(n);
      if (down && n === 2) throw new TypeError('Failed to fetch');
      return new Response(PARTS[n]);
    };
    await expect(read(joinParts(file, cache, () => {}, fetchImpl))).rejects.toThrow();
    expect(asked).toEqual([0, 1, 2]);
    expect([...cache.kept.keys()]).toEqual([partKey(URL_, 0, 'r1'), partKey(URL_, 1, 'r1')]);
    expect([...cache.kept.keys()].some((k) => k.endsWith('.onnx'))).toBe(false); // so the model isn't taken for complete

    down = false;
    asked = [];
    let bytes = 0;
    expect(await read(joinParts(file, cache, (n) => (bytes += n), fetchImpl))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(asked).toEqual([2]);
    expect(bytes).toBe(1); // only what was downloaded counts
    expect(cache.kept.size).toBe(0); // the whole file is kept next, so not twice
  });

  it('works when nothing can be kept on the device', async () => {
    const fetchImpl = async (url: string) => new Response(PARTS[Number(url.slice(-3))]);
    const full = { ...memoryCache(), put: () => Promise.reject(new Error('QuotaExceededError')) };
    expect(await read(joinParts(file, full, () => {}, fetchImpl))).toEqual([1, 2, 3, 4, 5, 6]);
    expect(await read(joinParts(file, null, () => {}, fetchImpl))).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('does not mix the parts of two versions of the model', async () => {
    const cache = memoryCache();
    await cache.put(partKey(URL_, 0, 'old'), new Response(new Uint8Array([9])));
    const fetchImpl = async (url: string) => new Response(PARTS[Number(url.slice(-3))]);
    expect(await read(joinParts(file, cache, () => {}, fetchImpl))).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
