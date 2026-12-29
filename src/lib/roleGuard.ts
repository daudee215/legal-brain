/**
 * Who may change which part of the shared chamber data.
 *
 * The same rules run in two places, so the app and the server always agree:
 *  - here, on the device: edits a role is not allowed to make are undone before they are sent;
 *  - in Supabase (supabase/role-guard.sql, `data_change_problem`): the real gate, which refuses a
 *    save that breaks the rules even if someone bypasses the app.
 * Keep both in step (recording an outcome: `cases_outcome_only`, newest in supabase/stage1-2026-12.sql).
 * `tests/unit/roleGuard.test.ts` holds the rule table both must follow.
 *
 * The rules are judged against the chamber's *current saved copy* (including the senior's settings),
 * never against what the sender claims.
 */
import type { ChamberSettings, Role } from '../types';
import { same } from './cloud/patch';
import { accessOf, type Action } from './permissions';

type Half = Record<string, unknown>;

/** Which right is needed to change each part of the shared data. `null` = any member. */
const NEEDS: Record<string, Action | 'senior' | null> = {
  cases: 'cases.edit',
  clients: 'cases.edit',
  causeList: 'cases.edit',
  deadlines: 'cases.edit',
  diary: 'diary.write',
  notifications: 'diary.write',
  docs: 'documents.upload',
  books: 'library',
  precedents: 'precedents',
  tasks: null,
  settings: 'senior',
  userTemplates: 'drafting',
};

const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/**
 * The saved case with only those changes in `nc` that are part of recording what happened at a hearing (what a clerk
 * does in Munshi Mode). The history may grow, and the stage, status, result and next date move with it. Without a new
 * hearing only the next date may move, to another day, and the mark that the client was reminded (`marks`: the server
 * accepts that one, see lib/cloud/sync.ts).
 */
function outcomeOf(oc: Half, nc: Half, marks: boolean): Half {
  const out = { ...oc };
  const take = (...keys: string[]) =>
    keys.forEach((k) => {
      if (nc[k] === undefined) delete out[k];
      else out[k] = nc[k];
    });
  const [oh, nh] = [arr(oc.hearings), arr(nc.hearings)];
  const kept = same(nh.slice(0, oh.length), oh);
  if (kept) take('hearings');
  if (kept && nh.length > oh.length) take('stage', 'status', 'result', 'nextHearing');
  else if (/^\d{4}-\d{2}-\d{2}/.test(String(nc.nextHearing ?? ''))) take('nextHearing');
  if (marks) take('remindedFor');
  return out;
}

/** True when the two lists hold the same cases in the same order, and nothing but outcomes (`outcomeOf`) was recorded. */
export function isOutcomeOnly(oldCases: unknown, newCases: unknown, marks = true): boolean {
  const o = arr(oldCases) as Half[];
  const n = arr(newCases) as Half[];
  if (o.length !== n.length) return false;
  return o.every((oc, i) => {
    const nc = n[i];
    if (!nc || typeof nc !== 'object' || !oc || typeof oc !== 'object') return false;
    return same(outcomeOf(oc, nc, marks), nc);
  });
}

function rightsOf(role: Role, saved: Half, userId?: string): ReadonlySet<Action> {
  const first = arr(saved.settings)[0];
  const settings = (first && typeof first === 'object' && !Array.isArray(first) ? first : undefined) as ChamberSettings | undefined;
  return accessOf(role, settings?.access, userId ? settings?.memberAccess?.[userId] : null);
}

/** The first part of the data this role may not change, or null when every change is allowed. */
export function dataChangeProblem(role: Role, saved: Half, next: Half, userId?: string, marks = true): string | null {
  if (role === 'senior') return null;
  const allowed = rightsOf(role, saved, userId);
  const keys = new Set([...Object.keys(saved), ...Object.keys(next)]);
  for (const k of keys) {
    // A missing part counts as an empty list; anything else must be a list to be sent at all.
    const n = next[k] === undefined ? [] : next[k];
    if (!Array.isArray(n)) return k;
    const o = saved[k] === undefined ? [] : saved[k];
    if (same(o, n)) continue;
    if (!(k in NEEDS)) return k;
    const need = NEEDS[k];
    if (need === null) continue;
    if (need === 'senior') return k;
    if (allowed.has(need)) continue;
    // A clerk without the right to edit cases can still record what happened at a hearing.
    if (k === 'cases' && allowed.has('diary.write') && isOutcomeOnly(saved.cases, next.cases, marks)) continue;
    return k;
  }
  return null;
}

/** A case on which something this person did was undone. */
export interface UndoneCase {
  id: string;
  title: string;
  /** 'gone': the chamber's copy has no such case (deleted or made private meanwhile, or this role may not add one). */
  why: 'role' | 'gone';
}

/** The cases of `next` that did not come out of `kept` as they were. */
function undoneCases(saved: Half, next: Half, kept: Half): UndoneCase[] {
  const list = (h: Half) => (arr(h.cases) as Half[]).filter((c) => c && typeof c === 'object');
  const byId = (h: Half) => new Map(list(h).map((c) => [String(c.id), c]));
  const [was, wanted, now] = [byId(saved), byId(next), byId(kept)];
  return [...new Set([...wanted.keys(), ...was.keys()])]
    .filter((id) => !same(wanted.get(id), now.get(id)))
    .map((id) => ({ id, title: String((was.get(id) ?? wanted.get(id))?.title ?? ''), why: was.has(id) ? 'role' : 'gone' }));
}

/**
 * Undo every change this role is not allowed to make, key by key. Returns the cleaned copy and what was undone.
 * Cases are undone one by one: an outcome recorded on one case never goes because of another case, or of another edit.
 */
export function undoForbidden(role: Role, saved: Half, next: Half, userId?: string, marks = true): { data: Half; undone: string[]; cases: UndoneCase[] } {
  const undone: string[] = [];
  let data: Half = next;
  const outcomes = () => {
    const mine = new Map((arr(next.cases) as Half[]).map((c) => [c?.id, c]));
    return (arr(saved.cases) as Half[]).map((c) => (mine.get(c?.id) ? outcomeOf(c, mine.get(c.id)!, marks) : c));
  };
  // Each pass finds one offending key; a handful at most.
  for (let i = 0; i < 20; i++) {
    const k = dataChangeProblem(role, saved, data, userId, marks);
    if (!k || undone.includes(k)) break;
    undone.push(k);
    data = { ...data, [k]: k === 'cases' && rightsOf(role, saved, userId).has('diary.write') ? outcomes() : (saved[k] ?? []) };
  }
  return { data, undone, cases: undone.includes('cases') ? undoneCases(saved, next, data) : [] };
}
