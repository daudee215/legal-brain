/**
 * Patch saves: send only what changed in a half of the chamber document, not the whole thing.
 *
 * A busy chamber's document grows to megabytes (every case with all its hearings), and the whole half used to go up
 * on every save. A patch says, per collection that changed:
 *  - `{ all: [...] }`  replace the collection (used when items lack unique ids);
 *  - `{ put, del, ids? }`  items added or changed (`put`), ids removed (`del`), and the full id order (`ids`) only
 *    when the order is not simply "same places, new items at the end".
 *
 * The server applies it to the copy at the version the device last saw (supabase/patch-saves.sql,
 * `apply_half_patch`, which must do exactly what `applyPatch` does here), then runs the same role rules on the
 * result as a full save. The sender checks `applyPatch(base, patch)` equals what it means to save before using a
 * patch, and falls back to a full save otherwise.
 */
import type { Half } from './split';

type Item = Record<string, unknown>;
export type KeyPatch = { all: unknown[] } | { put: Item[]; del: string[]; ids?: string[] };
export type HalfPatch = Record<string, KeyPatch>;

const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const idOf = (x: unknown): string | null => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const id = (x as Item).id;
  return typeof id === 'string' && id !== '' ? id : null;
};

/** Canonical form: Postgres jsonb re-orders object keys, so compare with sorted keys. */
export function canon(x: unknown): string {
  return JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Item)[k]])) : v,
  );
}
/** The same answer as comparing `canon` of both, without writing a whole practice out as text (that froze a large one for a second at each save). */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return asSaved(a) === asSaved(b);
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x ?? null, b[i] ?? null));
  }
  const [x, y] = [a as Item, b as Item];
  let n = 0;
  for (const k of Object.keys(x)) {
    if (x[k] === undefined) continue; // JSON leaves these out
    if (!same(x[k], y[k])) return false;
    n++;
  }
  for (const k of Object.keys(y)) if (y[k] !== undefined) n--;
  return n === 0;
}
/** JSON writes a number it cannot hold (NaN) as null. */
const asSaved = (x: unknown) => (typeof x === 'number' && !Number.isFinite(x) ? null : x);

/** Every item's id, or null when an item has none or two share one. */
function idList(a: unknown[]): string[] | null {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const x of a) {
    const id = idOf(x);
    if (id === null || seen.has(id)) return null;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function byId(a: unknown[]): Map<string, unknown> {
  const m = new Map<string, unknown>();
  for (const x of a) {
    const id = idOf(x);
    if (id !== null) m.set(id, x);
  }
  return m;
}

/** Apply one collection's patch. Mirrors `apply_half_patch` in supabase/patch-saves.sql. */
function applyKey(old: unknown[], p: KeyPatch): unknown[] {
  if ('all' in p) return arr(p.all);
  const puts = byId(arr(p.put));
  const olds = byId(old);
  if (p.ids) {
    return p.ids.map((id) => {
      const v = puts.get(id) ?? olds.get(id);
      if (v === undefined) throw new Error(`bad patch: unknown item ${id}`);
      return v;
    });
  }
  const del = new Set(arr(p.del).filter((x): x is string => typeof x === 'string'));
  const kept = old.filter((x) => !del.has(idOf(x) ?? '')).map((x) => {
    const id = idOf(x);
    return id !== null && puts.has(id) ? puts.get(id) : x;
  });
  const added = arr(p.put).filter((x) => {
    const id = idOf(x);
    return id !== null && !olds.has(id);
  });
  return [...kept, ...added];
}

/** The half after applying `patch` to `base`. */
export function applyPatch(base: Half, patch: HalfPatch): Half {
  const out: Half = { ...base };
  for (const [k, p] of Object.entries(patch)) out[k] = applyKey(arr(base[k]), p);
  return out;
}

/** The patch that turns `base` into `next` (only collections that differ). */
export function makePatch(base: Half, next: Half): HalfPatch {
  const out: HalfPatch = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(next)])) {
    const a = arr(base[k]);
    const b = arr(next[k]);
    if (same(a, b)) continue;
    const ib = idList(b);
    if (!idList(a) || !ib) {
      out[k] = { all: b };
      continue;
    }
    const olds = byId(a);
    const keep = new Set(ib);
    const p: { put: Item[]; del: string[]; ids?: string[] } = {
      put: b.filter((x) => !same(olds.get(idOf(x)!), x)) as Item[],
      del: [...olds.keys()].filter((id) => !keep.has(id)),
    };
    if (!same(applyKey(a, p), b)) p.ids = ib;
    out[k] = p;
  }
  return out;
}

/** True when `size` is at most 80% of what `half` takes as text. Stops counting as soon as that is certain. */
function muchSmaller(size: number, half: Half): boolean {
  let n = 0;
  for (const [k, list] of Object.entries(half)) {
    n += k.length + 5; // "key":[],
    for (const x of arr(list)) {
      n += JSON.stringify(x).length + 1;
      if (size <= n * 0.8) return true;
    }
  }
  return size <= n * 0.8;
}

/**
 * The patch to send instead of `next`, or null when a full save is the better (or only safe) choice:
 * the patch must rebuild `next` exactly, and be clearly smaller.
 */
export function patchFor(base: Half | null | undefined, next: Half): HalfPatch | null {
  if (!base) return null;
  try {
    const patch = makePatch(base, next);
    if (!same(applyPatch(base, patch), next)) return null;
    return muchSmaller(JSON.stringify(patch).length, next) ? patch : null;
  } catch {
    return null;
  }
}
