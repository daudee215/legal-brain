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
const same = (a: unknown, b: unknown) => canon(a) === canon(b);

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

/**
 * The patch to send instead of `next`, or null when a full save is the better (or only safe) choice:
 * the patch must rebuild `next` exactly, and be clearly smaller.
 */
export function patchFor(base: Half | null | undefined, next: Half): HalfPatch | null {
  if (!base) return null;
  try {
    const patch = makePatch(base, next);
    if (!same(applyPatch(base, patch), next)) return null;
    if (JSON.stringify(patch).length > JSON.stringify(next).length * 0.8) return null;
    return patch;
  } catch {
    return null;
  }
}
