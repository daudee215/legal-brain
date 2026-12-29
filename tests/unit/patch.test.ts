import { describe, expect, it, vi } from 'vitest';
import { applyPatch, canon, makePatch, patchFor, same } from '../../src/lib/cloud/patch';
import type { Half } from '../../src/lib/cloud/split';

const item = (id: string, v = 0) => ({ id, title: `Case ${id}`, v, hearings: [{ date: '2026-12-14', note: 'x'.repeat(40) }] });
const big = (n: number) => Array.from({ length: n }, (_, i) => item(`c${i}`));

describe('patch saves: makePatch / applyPatch', () => {
  it('an edit to one case sends that case only', () => {
    const base: Half = { cases: big(500), diary: [] };
    const next: Half = { cases: base.cases.map((c, i) => (i === 250 ? { ...(c as object), v: 1 } : c)), diary: [] };
    const p = makePatch(base, next);
    expect(Object.keys(p)).toEqual(['cases']);
    expect(p.cases).toEqual({ put: [next.cases[250]], del: [] });
    expect(canon(applyPatch(base, p))).toBe(canon(next));
    expect(JSON.stringify(p).length).toBeLessThan(JSON.stringify(next).length / 100);
  });

  it('deletes by id and adds at the end without an id list', () => {
    const base: Half = { tasks: [item('a'), item('b'), item('c')] };
    const next: Half = { tasks: [item('a'), item('c'), item('d')] };
    const p = makePatch(base, next);
    expect(p.tasks).toEqual({ put: [item('d')], del: ['b'] });
    expect(canon(applyPatch(base, p))).toBe(canon(next));
  });

  it('sends the id order when an item is added at the front or the list is re-ordered', () => {
    const base: Half = { cases: [item('a'), item('b')] };
    for (const cases of [[item('n'), item('a'), item('b')], [item('b'), item('a')]]) {
      const p = makePatch(base, { cases });
      expect((p.cases as { ids?: string[] }).ids).toEqual(cases.map((c) => c.id));
      expect(canon(applyPatch(base, p))).toBe(canon({ cases }));
    }
  });

  it('replaces the whole list when items have no unique ids', () => {
    for (const [a, b] of [
      [[{ x: 1 }], [{ x: 2 }]],
      [[item('a'), item('a')], [item('a')]],
      [[1, 2], [3]],
    ]) {
      const p = makePatch({ k: a }, { k: b });
      expect(p.k).toEqual({ all: b });
      expect(canon(applyPatch({ k: a }, p))).toBe(canon({ k: b }));
    }
  });

  it('ignores key order inside items (Postgres re-orders keys)', () => {
    const base: Half = { cases: [{ id: 'a', title: 't', v: 1 }] };
    const next: Half = { cases: [{ v: 1, title: 't', id: 'a' }] };
    expect(makePatch(base, next)).toEqual({});
  });

  it('refuses an id order naming an item it does not have', () => {
    expect(() => applyPatch({ k: [item('a')] }, { k: { put: [], del: [], ids: ['a', 'zz'] } })).toThrow(/unknown item/);
  });

  it('random edits always rebuild exactly', () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let round = 0; round < 300; round++) {
      const base: Half = { cases: big(rnd(30)), diary: big(rnd(5)) };
      const next: Half = structuredClone(base);
      const list = next.cases as ReturnType<typeof item>[];
      for (let e = rnd(6); e > 0; e--) {
        const op = rnd(5);
        if (op === 0) list.push(item(`n${round}-${e}`));
        else if (op === 1) list.unshift(item(`f${round}-${e}`));
        else if (op === 2 && list.length) list.splice(rnd(list.length), 1);
        else if (op === 3 && list.length) list[rnd(list.length)].v++;
        else if (list.length > 1) list.reverse();
      }
      const p = makePatch(base, next);
      expect(canon(applyPatch(base, p))).toBe(canon(next));
    }
  });
});

describe('same', () => {
  it('gives the answer of comparing the text with sorted keys', () => {
    const odd = [null, undefined, 0, -0, 1, NaN, '', 'a', true, false, [], {}, [1], [undefined], [null], [NaN], { a: 1 }, { a: undefined }, { a: null }, { b: undefined, a: 1 }, { a: 1, b: 2 }, { b: 2, a: 1 }, { a: [{ x: 1, y: 2 }] }, { a: [{ y: 2, x: 1 }] }, { a: { b: [] } }, { a: { b: {} } }];
    for (const a of odd) for (const b of odd) expect(same(a, b), `${String(JSON.stringify(a))} / ${String(JSON.stringify(b))}`).toBe(canon(a) === canon(b));
  });
});

describe('patchFor', () => {
  it('is null without a base, or when the patch would not be clearly smaller', () => {
    const next: Half = { cases: [item('a', 1)] };
    expect(patchFor(null, next)).toBeNull();
    expect(patchFor({ cases: [item('a')] }, next)).toBeNull(); // the only case changed: a patch is no smaller
  });

  it('does not write a big chamber out as text to send one case (that froze the page at every save)', () => {
    const base: Half = { cases: big(400) };
    const next = structuredClone(base) as { cases: { title: string }[] };
    next.cases[200].title = 'Renamed';
    const whole = JSON.stringify(base).length;
    const spy = vi.spyOn(JSON, 'stringify');
    const patch = patchFor(base, next);
    const written = spy.mock.results.reduce((n, r) => n + String(r.value).length, 0);
    spy.mockRestore();
    expect(patch).toEqual({ cases: { put: [expect.objectContaining({ title: 'Renamed' })], del: [] } });
    expect(written).toBeLessThan(whole / 10);
  });
  it('gives the patch for a small change to a big chamber', () => {
    const base: Half = { cases: big(100) };
    const next: Half = { cases: [...base.cases, item('new')] };
    expect(patchFor(base, next)).toEqual({ cases: { put: [item('new')], del: [] } });
  });
});
