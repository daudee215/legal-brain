/**
 * Three-way merge of the chamber document, so two people (or two devices) editing at once never
 * erase each other's work. `base` is the last version both sides agreed on.
 *
 * Rules, per record (matched by key):
 * - changed on one side only → take that side (including a delete)
 * - changed on both → merge field by field; if the same field differs, the local side wins
 * - deleted on one side but edited on the other → keep the edited record (never lose work)
 * The hearings, work, payments and promises inside a record follow the same rules one by one (`mergeEntries`), and
 * when two people gave a case different next dates, `settleNextDate` decides.
 */

import { pktDateKey, todayKey } from '../dates';
// Postgres re-orders object keys, so two copies of one record can differ in key order alone: that is not a change.
import { canon, same as eq } from './patch';

type AnyRec = Record<string, unknown>;
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/**
 * Lists inside a record that two people add to on their own. Any other list is one value: merging who a case is
 * assigned to could leave nobody, and a template's fields belong with its text.
 */
const ENTRIES = ['hearings', 'work', 'payments', 'promises', 'caseIds', 'tags'];

const entryId = (x: unknown): string => {
  const id = (x as AnyRec | null)?.id;
  return typeof id === 'string' ? id : '';
};
/**
 * What an entry says. Not a hearing's `undo` (it only remembers the case before it and is rewritten here) nor a payment's
 * receipt number (an older payment gets its own when one before it is deleted): two copies of one entry can differ in them.
 */
const said = (x: unknown): string => canon(x && typeof x === 'object' && ('undo' in x || 'no' in x) ? { ...x, undo: undefined, no: undefined } : (x ?? null));
/** What tells the entries of a list apart: their id or, when they have none, what they say (equal ones are counted: two equal payments can both be real). */
function entryKeys(list: unknown[]): string[] {
  const n = new Map<string, number>();
  return list.map((x) => {
    const k = entryId(x) || said(x);
    n.set(k, (n.get(k) ?? 0) + 1);
    return `${n.get(k)} ${k}`;
  });
}
/** The entries of `side` that `base` does not have. */
function added(base: unknown, side: unknown): unknown[] {
  const have = new Set(entryKeys(arr(base)));
  const keys = entryKeys(arr(side));
  return arr(side).filter((_, i) => !have.has(keys[i]));
}

/**
 * Where each entry of `base` is in `side` (-1: removed). One without an id that was corrected matches nothing any
 * more, but it is still in its place: right after the entry before it (unless `other` has that one too: then both added it).
 */
function follow(base: unknown[], side: unknown[], other: unknown[]): number[] {
  const keys = entryKeys(side);
  const both = new Set(entryKeys(other));
  const isOwn = (x: unknown) => !!x && typeof x === 'object' && !entryId(x);
  const at = new Map(keys.map((k, i) => [k, i]));
  const found = entryKeys(base).map((k) => at.get(k) ?? -1);
  const taken = new Set(found);
  let last = -1;
  return found.map((i, n) => {
    const next = last + 1;
    const place = i < 0 && !taken.has(next) && isOwn(base[n]) && isOwn(side[next]) && !both.has(keys[next]) ? next : i;
    if (place >= 0) taken.add((last = place));
    return place;
  });
}

/**
 * Merge a list inside a record entry by entry. The server's entries stay first and in their order, what this device
 * added comes after them: the rule for clerks (lib/roleGuard.ts) accepts a hearing only that way.
 */
function mergeEntries(base: unknown[], local: unknown[], remote: unknown[]): unknown[] {
  const [inL, inR] = [follow(base, local, remote), follow(base, remote, local)];
  /** The entries one side added, by what tells them apart. */
  const fresh = (side: unknown[], at: number[]) => {
    const places = side.map((_, i) => i).filter((i) => !at.includes(i));
    return entryKeys(places.map((i) => side[i])).map((k, n) => [k, places[n]] as const);
  };
  const mine = new Map(fresh(local, inL).map(([k, i]) => [k, local[i]]));
  const theirs = new Map(fresh(remote, inR).map(([k, i]) => [i, k]));
  const out: unknown[] = [];
  remote.forEach((r, j) => {
    const k = theirs.get(j);
    if (k !== undefined) {
      // Added there. The same one here too (its save arrived but the answer was lost) is one entry, not two.
      out.push(mine.has(k) && entryId(r) ? mergeRecord(undefined, mine.get(k), r) : r);
      mine.delete(k);
      return;
    }
    const i = inR.indexOf(j);
    const b = base[i];
    const l = inL[i] < 0 ? undefined : local[inL[i]];
    if (l === undefined) {
      if (!eq(r, b)) out.push(r); // removed here, corrected there → keep the correction
    } else if (eq(l, b) || eq(l, r) || (!eq(r, b) && !entryId(b) && said(l) === said(r))) out.push(r);
    else if (eq(r, b)) out.push(l);
    else if (entryId(b) || said(l) === said(b) || said(r) === said(b)) out.push(mergeRecord(b, l, r));
    else out.push(r, l); // both corrected it: keep both, a person can delete the wrong one
  });
  base.forEach((b, i) => {
    if (inR[i] < 0 && inL[i] >= 0 && !eq(local[inL[i]], b)) out.push(local[inL[i]]); // removed there, corrected here
  });
  return [...out, ...mine.values()];
}

/** A receipt number that either copy of a fee ledger has given is not given again. */
const highest = (a: unknown, b: unknown): number => Math.max(Number(a ?? 0), Number(b ?? 0));

function mergeRecord<T>(b: T, l: T, r: T): T {
  if (typeof l !== 'object' || l === null || Array.isArray(l) || typeof r !== 'object' || r === null || Array.isArray(r)) return l;
  const out: Record<string, unknown> = {};
  const bo = (b ?? {}) as Record<string, unknown>;
  const lo = l as Record<string, unknown>;
  const ro = r as Record<string, unknown>;
  for (const k of new Set([...Object.keys(ro), ...Object.keys(lo)])) {
    const lv = lo[k];
    const rv = ro[k];
    // Both made the record: a blank here (the fee a payment entered first leaves at 0) does not win over what the other wrote.
    const untouched = eq(lv, bo[k]) || (!b && !lv);
    const v = untouched ? rv : ENTRIES.includes(k) && !eq(rv, bo[k]) ? mergeEntries(arr(bo[k]), arr(lv), arr(rv)) : lv;
    if (k === 'lastReceipt') out[k] = highest(lv, rv);
    else if (v !== undefined) out[k] = v;
  }
  return out as T;
}

/** Two people gave a case different next dates before syncing, and nothing says which is right. */
export interface DateClash {
  id: string;
  title: string;
  /** Day keys: the one the case has now, and the one it could have ('' when the other person fixed no next date). */
  kept: string;
  other: string;
}

const dayOf = (c: AnyRec) => pktDateKey(String(c.nextHearing ?? ''));
/** The day of the newest hearing `side` has and `base` does not ('' when there is none). */
const newestHearing = (base: AnyRec, side: AnyRec): string =>
  added(base.hearings, side.hearings).reduce<string>((max, h) => {
    const day = pktDateKey(String((h as AnyRec).date ?? ''));
    return day > max ? day : max;
  }, '');
const closed = (c: AnyRec) => c.status === 'decided' || c.status === 'disposed';
const put = (out: AnyRec, k: string, v: unknown) => {
  if (v === undefined) delete out[k];
  else out[k] = v;
};
/** What recording a hearing changes in a case, besides its history. */
const STATE = ['nextHearing', 'status', 'stage', 'result'];

/**
 * Whose next date holds: the one from the newer hearing. When that does not settle it, the earliest day still to
 * come, because being early is safer than missing the hearing (`sure` is false: a person has to check).
 */
function laterCopy(l: AnyRec, r: AnyRec, newL: string, newR: string): { win: AnyRec; sure: boolean } {
  if (newL && newR && newL !== newR) return { win: newL > newR ? l : r, sure: true };
  const byDay = [l, r].sort((a, b) => (dayOf(a) < dayOf(b) ? -1 : 1));
  const today = todayKey();
  return { win: byDay.find((c) => dayOf(c) >= today) ?? byDay[1], sure: false };
}

/** Both sides changed the case and have it fixed for different days. */
function settleNextDate(b: AnyRec, l: AnyRec, r: AnyRec, out: AnyRec, clashes: DateClash[]) {
  const [was, dl, dr] = [dayOf(b), dayOf(l), dayOf(r)];
  if (dl === dr) return;
  // The side that did not move the date (at most its time of day) and recorded no hearing has nothing to say about it.
  const still = (c: AnyRec, day: string) => day === was && arr(c.hearings).length <= arr(b.hearings).length;
  const { win, sure } = still(l, dl) ? { win: r, sure: true } : still(r, dr) ? { win: l, sure: true } : laterCopy(l, r, newestHearing(b, l), newestHearing(b, r));
  for (const k of STATE) {
    const both = !eq(l[k], b[k]) && !eq(r[k], b[k]);
    // Never one person's date with the other's "decided", which would leave the case out of every reminder.
    const goesAlong = k === 'nextHearing' || (k !== 'stage' && closed(l) !== closed(r));
    if (goesAlong || both) put(out, k, win[k]);
  }
  if (!sure) clashes.push({ id: String(b.id), title: String(out.title ?? ''), kept: dayOf(win), other: win === l ? dr : dl });
}

/** Each hearing remembers the case as it was before it (for deleting it later). The first one recorded here now follows those from the server. */
function relinkHearings(b: AnyRec, r: AnyRec, out: AnyRec) {
  type H = { undo?: { before: unknown; after: unknown } };
  const list = arr(out.hearings) as H[];
  const i = list.indexOf(added(r.hearings, list)[0] as H);
  const prev = list[i - 1];
  if (!prev?.undo || !list[i].undo || !added(b.hearings, r.hearings).includes(prev)) return;
  list[i] = { ...list[i], undo: { ...list[i].undo!, before: prev.undo.after } };
}

const mergeCase = (clashes: DateClash[]) => (b: AnyRec, l: AnyRec, r: AnyRec): AnyRec => {
  const out = mergeRecord(b, l, r);
  if (!b) return out;
  settleNextDate(b, l, r, out, clashes);
  if (!eq(l.hearings, b.hearings) && !eq(r.hearings, b.hearings)) relinkHearings(b, r, out);
  return out;
};

/** One record of a collection that both sides changed. */
export const mergeOne = (collection: string, base: object, local: object, remote: object): object =>
  (collection === 'cases' ? mergeCase([]) : mergeRecord)(base as AnyRec, local as AnyRec, remote as AnyRec);

/**
 * A case or fee ledger that is in this person's private part and in the chamber's copy too: a colleague's edit from
 * before it was made private arrived late. The private one stays, plus what the colleague added; a hearing of theirs
 * newer than any it has also moves the case on.
 */
export function withAdded<T extends object>(mine: T, theirs: T): T {
  const [m, t] = [mine as AnyRec, theirs as AnyRec];
  const out: AnyRec = { ...m };
  for (const k of ENTRIES) {
    const more = added(m[k], t[k]);
    if (more.length) out[k] = [...arr(m[k]), ...more];
  }
  if (t.lastReceipt) out.lastReceipt = highest(m.lastReceipt, t.lastReceipt);
  if (newestHearing(m, t) > newestHearing({}, m)) for (const k of STATE) put(out, k, t[k]);
  return out as T;
}

export function mergeList<T>(base: T[] = [], local: T[] = [], remote: T[] = [], key: (x: T) => string, both: (b: T, l: T, r: T) => T = mergeRecord): T[] {
  const B = new Map(base.map((x) => [key(x), x]));
  const L = new Map(local.map((x) => [key(x), x]));
  const R = new Map(remote.map((x) => [key(x), x]));
  const order = [...remote.map(key), ...local.map(key).filter((k) => !R.has(k))];
  const out: T[] = [];
  for (const k of order) {
    const b = B.get(k);
    const l = L.get(k);
    const r = R.get(k);
    if (b === undefined) {
      // added on one or both sides
      if (l !== undefined && r !== undefined) out.push(both(undefined as T, l, r));
      else out.push((l ?? r) as T);
      continue;
    }
    const lChanged = l === undefined || !eq(l, b);
    const rChanged = r === undefined || !eq(r, b);
    if (l === undefined && r === undefined) continue; // deleted on both
    if (l === undefined) {
      if (rChanged) out.push(r as T); // local deleted, remote edited → keep edit
      continue;
    }
    if (r === undefined) {
      if (lChanged) out.push(l); // remote deleted, local edited → keep edit
      continue;
    }
    if (!lChanged) out.push(r);
    else if (!rChanged) out.push(l);
    else out.push(both(b, l, r));
  }
  return out;
}

const KEYS: Record<string, (x: AnyRec) => string> = {
  fees: (x) => String(x.caseId),
  causeList: (x) => `${x.date}|${x.caseId}`,
};
const byId = (x: AnyRec) => String(x.id);

/**
 * Only the records that differ between the last agreed copy and this device's, as a small pair that `mergeDocs`
 * can lay over any newer copy (a record in `base` but not in `local` was deleted here). null when nothing differs.
 */
export function changesOnly(base: AnyRec, local: AnyRec): { base: AnyRec; local: AnyRec } | null {
  const out: { base: AnyRec; local: AnyRec } = { base: {}, local: {} };
  let any = false;
  for (const k of new Set([...Object.keys(base), ...Object.keys(local)])) {
    const key = KEYS[k] ?? byId;
    const B = new Map(((base[k] as AnyRec[]) ?? []).map((x) => [key(x), x]));
    const L = new Map(((local[k] as AnyRec[]) ?? []).map((x) => [key(x), x]));
    const ids = [...new Set([...B.keys(), ...L.keys()])].filter((id) => !eq(B.get(id), L.get(id)));
    if (!ids.length) continue;
    any = true;
    out.base[k] = ids.filter((id) => B.has(id)).map((id) => B.get(id));
    out.local[k] = ids.filter((id) => L.has(id)).map((id) => L.get(id));
  }
  return any ? out : null;
}

/** Merge two halves of the chamber document collection by collection. Cases left with a date somebody has to check are added to `clashes`. */
export function mergeDocs(base: AnyRec = {}, local: AnyRec = {}, remote: AnyRec = {}, clashes: DateClash[] = []): AnyRec {
  const out: AnyRec = {};
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const b = base[k];
    const l = local[k];
    const r = remote[k];
    if (Array.isArray(l) || Array.isArray(r)) out[k] = mergeList((b as AnyRec[]) ?? [], (l as AnyRec[]) ?? [], (r as AnyRec[]) ?? [], KEYS[k] ?? byId, k === 'cases' ? mergeCase(clashes) : undefined);
    else out[k] = eq(l, b) ? r : l;
  }
  return out;
}
