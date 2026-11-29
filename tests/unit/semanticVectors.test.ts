import { describe, expect, it } from 'vitest';
import { withEnglishHint } from '../../src/lib/urduGlossary';
import { decodeVectorSet, dequantize, encodeVectorSet, fuseRanks, normalize, quantize, scoreAll, topK } from '../../src/lib/semantic/vectors';

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => Array.from(a).reduce((s, x, i) => s + x * b[i], 0);
const buf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

// tiny 4-dimensional "embeddings": bail, murder, rent, and one between bail and murder
const V = {
  bail: normalize([1, 0.1, 0, 0]),
  murder: normalize([0, 1, 0.1, 0]),
  rent: normalize([0, 0, 0.2, 1]),
  mixed: normalize([0.7, 0.7, 0, 0]),
};
const IDS = ['sc-bail', 'lhc-murder', 'shc-rent', 'ihc-mixed'];
const set = () => decodeVectorSet(buf(encodeVectorSet([V.bail, V.murder, V.rent, V.mixed], 4)), IDS);

describe('quantize', () => {
  it('maps the largest component to ±127 and round-trips within one step', () => {
    const v = [0.5, -0.25, 0.1, 0];
    const { q, scale } = quantize(v);
    expect(Math.max(...Array.from(q).map(Math.abs))).toBe(127);
    const back = dequantize(q, scale);
    v.forEach((x, i) => expect(Math.abs(back[i] - x)).toBeLessThanOrEqual(scale / 2 + 1e-9));
  });

  it('leaves an all-zero vector at zero', () => {
    const { q, scale } = quantize([0, 0, 0]);
    expect(Array.from(q)).toEqual([0, 0, 0]);
    expect(scale).toBe(1);
  });

  it('keeps cosine similarity close to the full-precision value', () => {
    const a = normalize([0.3, -0.2, 0.9, 0.1, -0.4, 0.05, 0.6, -0.7]);
    const b = normalize([0.25, -0.1, 0.8, 0.3, -0.5, 0.0, 0.4, -0.6]);
    const qa = quantize(a);
    const approx = dot(qa.q, b) * qa.scale;
    expect(Math.abs(approx - dot(a, b))).toBeLessThan(0.01);
  });
});

describe('vector file', () => {
  it('encodes and decodes the ids, dimensions and values', () => {
    const s = set();
    expect(s.dims).toBe(4);
    expect(s.ids).toEqual(IDS);
    expect(s.data.length).toBe(16);
    expect(dequantize(s.data.subarray(0, 4), s.scales[0])[0]).toBeCloseTo(V.bail[0], 2);
  });

  it('is 12 bytes of header, 4 bytes of scale and 1 byte per dimension per item', () => {
    expect(encodeVectorSet([V.bail, V.murder], 4).byteLength).toBe(12 + 2 * 4 + 2 * 4);
  });

  it('rejects a mismatched id list, a truncated file and the wrong file', () => {
    const bytes = encodeVectorSet([V.bail, V.murder], 4);
    expect(() => decodeVectorSet(buf(bytes), ['only-one'])).toThrow(/2 items but 1 ids/);
    expect(() => decodeVectorSet(buf(bytes.slice(0, bytes.length - 1)), ['a', 'b'])).toThrow(/truncated/);
    expect(() => decodeVectorSet(new ArrayBuffer(16), [])).toThrow(/not a Smart search vector file/);
  });

  it('refuses vectors of the wrong length', () => {
    expect(() => encodeVectorSet([[1, 0, 0]], 4)).toThrow(/3 dimensions/);
  });
});

describe('scoring and ranking', () => {
  it('scores ≈ cosine similarity', () => {
    const scores = scoreAll(set(), V.bail);
    expect(scores[0]).toBeCloseTo(1, 1);
    expect(scores[2]).toBeCloseTo(dot(V.bail, V.rent), 1);
  });

  it('ranks the closest items first', () => {
    expect(topK(set(), normalize([0.9, 0.3, 0, 0]), 3).map((h) => h.id)).toEqual(['sc-bail', 'ihc-mixed', 'lhc-murder']);
    expect(topK(set(), V.rent, 1).map((h) => h.id)).toEqual(['shc-rent']);
  });

  it('can be limited to some ids, and k = 0 gives nothing', () => {
    expect(topK(set(), V.bail, 5, (id) => id.startsWith('lhc') || id.startsWith('shc')).map((h) => h.id)).toEqual(['lhc-murder', 'shc-rent']);
    expect(topK(set(), V.bail, 0)).toEqual([]);
  });

  it('refuses a query of the wrong size', () => {
    expect(() => scoreAll(set(), [1, 0])).toThrow(/2 dimensions/);
  });
});

describe('fuseRanks', () => {
  it('puts an item found by both meaning and keywords first', () => {
    expect(fuseRanks([['a', 'b', 'c'], ['c', 'd']])[0]).toBe('c');
  });

  it('keeps every item once, and keeps order for a single list', () => {
    expect(fuseRanks([['x', 'y', 'z']])).toEqual(['x', 'y', 'z']);
    expect(new Set(fuseRanks([['a', 'b'], ['b', 'c']])).size).toBe(3);
  });

  it('breaks ties by first appearance', () => {
    expect(fuseRanks([['a'], ['b']])).toEqual(['a', 'b']);
  });
});

describe('withEnglishHint', () => {
  it('adds the glossary English to an Urdu query and leaves English alone', () => {
    expect(withEnglishHint('قتل کے مقدمے میں ضمانت')).toBe('قتل کے مقدمے میں ضمانت (bail qatl murder 302)');
    expect(withEnglishHint('bail in murder')).toBe('bail in murder');
    expect(withEnglishHint('کچھ اور')).toBe('کچھ اور');
  });
});
