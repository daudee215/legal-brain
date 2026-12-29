/**
 * Private items in a shared chamber: which records belong only to the signed-in person, and how they
 * are kept out of the chamber's shared document.
 *
 * In a cloud chamber the store keeps two parts:
 *  - the chamber's shared copy (chamber_data / chamber_billing, readable by every member or every senior);
 *  - this person's private part (user_private_data, readable only by them — see lib/privateData.ts).
 * Pages see one practice: `overlayPrivate` lays the private part over the shared copy. Every write is split
 * back with `splitPrivate`, so a private record never reaches the shared copy, not even for seniors.
 *
 * What is private:
 *  - a case marked `private`, and everything that belongs to it: its hearings (inside the case), cause-list
 *    entries, fee ledger, expenses, deadlines, documents, diary notes and tasks (linked by `caseId`);
 *  - a diary note, task or document marked `private` on its own;
 *  - a client marked `private` (one added with a private case), unless a shared case is linked to it;
 *  - this person's Law Books shelf (and the book PDFs), once their private store is reachable;
 *  - a drafting template (userTemplates) made with "Share with chamber" off.
 * Shared clients and precedents that list a private case keep that id only in the private part (`links`).
 *
 * The two parts are saved one after the other and reach the person's other devices at different moments, so a record
 * can be in both for a while. That alone says nothing about where it belongs: each move leaves a stamp on the record
 * (`sharedAt` or `privateAt`) and the newer move counts. Without a stamp both copies are left alone.
 *
 * Pure functions only: no storage, no React.
 */
import { mergeOne, withAdded } from './cloud/merge';
import { same } from './cloud/patch';
import type { Book, Case, CauseListEntry, Client, Db, Deadline, DiaryEntry, DocFile, DraftTemplate, Expense, FeeLedger, Task } from '../types';

/** Ids of private cases listed on a shared client or precedent, put back when the practice is shown. */
export interface PrivateLink {
  /** `client:<id>` or `precedent:<id>`. */
  id: string;
  caseIds: string[];
}

export interface PrivatePart {
  cases: Case[];
  clients: Client[];
  causeList: CauseListEntry[];
  diary: DiaryEntry[];
  docs: DocFile[];
  tasks: Task[];
  deadlines: Deadline[];
  books: Book[];
  fees: FeeLedger[];
  expenses: Expense[];
  /** Drafting templates made with "Share with chamber" off. */
  userTemplates: DraftTemplate[];
  links: PrivateLink[];
}

export const PRIVATE_KEYS = ['cases', 'clients', 'causeList', 'diary', 'docs', 'tasks', 'deadlines', 'books', 'fees', 'expenses', 'userTemplates', 'links'] as const;

export function emptyPrivate(): PrivatePart {
  return { cases: [], clients: [], causeList: [], diary: [], docs: [], tasks: [], deadlines: [], books: [], fees: [], expenses: [], userTemplates: [], links: [] };
}

/** A private part read from storage or the server: every collection present, only arrays kept. */
export function cleanPrivate(v: unknown): PrivatePart {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const out = emptyPrivate() as unknown as Record<string, unknown[]>;
  for (const k of PRIVATE_KEYS) out[k] = Array.isArray(o[k]) ? (o[k] as unknown[]).filter((x) => x && typeof x === 'object') : [];
  return out as unknown as PrivatePart;
}

export function isEmptyPrivate(p: PrivatePart): boolean {
  return PRIVATE_KEYS.every((k) => p[k].length === 0);
}

export interface SplitOptions {
  /** The signed-in member. */
  meId: string;
  /** Move this person's Law Books into the private part (only once their private store is reachable). */
  booksPrivate: boolean;
  /** This person may not write the chamber's fees and expenses: the ones they enter stay in their private part. */
  feesPrivate?: boolean;
  /** Which copy of the private store this device knows (its savedAt, '' for none): noted on what is shared. */
  seen?: string;
}

/** Ids of the private cases in a practice. */
export function privateCaseIds(db: Pick<Db, 'cases'>): Set<string> {
  return new Set(db.cases.filter((c) => c.private).map((c) => c.id));
}

/** True when a record is visible only to its owner: marked private itself, or it belongs to a private case. */
export function isPrivateItem(x: { private?: boolean; caseId?: string }, db: Pick<Db, 'cases'>): boolean {
  if (x.private) return true;
  return !!x.caseId && db.cases.some((c) => c.id === x.caseId && c.private);
}

/** A record of either part, with the stamp of its last move. */
interface Row {
  id?: string;
  caseId?: string;
  date?: string;
  private?: boolean;
  sharedAt?: string;
  privateAt?: string;
  /** `seen` of the device that shared it: another device may know a newer private copy, with more in it. */
  sharedFrom?: string;
}
const ROW_KEYS = ['cases', 'clients', 'causeList', 'diary', 'docs', 'tasks', 'deadlines', 'books', 'fees', 'expenses', 'userTemplates'] as const;
export type RowKey = (typeof ROW_KEYS)[number];
/** What tells the records of a collection apart. */
export const rowKey = (k: RowKey, x: object): string => {
  const r = x as Row;
  return String(k === 'fees' ? r.caseId : k === 'causeList' ? `${r.date}|${r.caseId}` : r.id);
};
const rowsOf = (p: Db | PrivatePart, k: RowKey) => (p[k] ?? []) as Row[];

/** Where a record that is in both parts belongs; 'both' when nothing says. */
type Side = 'shared' | 'private' | 'both';
const newerMove = (mine: Row, theirs: Row): Side => {
  const [p, s] = [mine.privateAt ?? '', theirs.sharedAt ?? ''];
  return s > p ? 'shared' : p > s ? 'private' : 'both';
};

/** Every record that is in both parts. What belongs to a case, and was not made private on its own, goes where the case goes. */
function overlaps(shared: Db, priv: PrivatePart): Record<RowKey, Map<string, Side>> {
  const out = {} as Record<RowKey, Map<string, Side>>;
  const myCases = new Set(priv.cases.map((c) => c.id));
  const caseSide = (id: string): Side => out.cases.get(id) ?? (myCases.has(id) ? 'private' : 'shared');
  for (const k of ROW_KEYS) {
    out[k] = new Map();
    const mine = new Map(rowsOf(priv, k).map((x) => [rowKey(k, x), x]));
    if (!mine.size) continue;
    for (const s of rowsOf(shared, k)) {
      const p = mine.get(rowKey(k, s));
      if (!p) continue;
      const side = newerMove(p, s);
      out[k].set(rowKey(k, s), side === 'both' && k !== 'cases' && !p.private && s.caseId ? caseSide(s.caseId) : side);
    }
  }
  return out;
}

/** The record with the stamp of a move made now, always later than the move it follows (a device's clock can be behind). */
function moved<T extends object>(x: T, to: 'sharedAt' | 'privateAt', sharedFrom?: string): T {
  const { sharedAt, privateAt, sharedFrom: _f, ...rest } = x as T & Row;
  void _f;
  const last = (to === 'sharedAt' ? privateAt : sharedAt) ?? '';
  const now = new Date().toISOString();
  const after = last >= now ? Date.parse(last) + 1 : NaN;
  return { ...rest, [to]: after < 8.64e15 ? new Date(after).toISOString() : now, ...(sharedFrom !== undefined && { sharedFrom }) } as unknown as T;
}
/** Records this person shared but the chamber does not take from them: private again. */
export const backToPrivate = (rows: object[]): object[] => rows.map((x) => moved(mark(x), 'privateAt'));

/** `next` with those records of `was` that `keep` names put back in their old places. */
function putBack(was: Row[], next: Row[], key: (x: Row) => string, keep: (key: string) => boolean): Row[] {
  const have = new Set(next.map(key));
  const out = [...next];
  let after = -1;
  for (const x of was) {
    const id = key(x);
    if (have.has(id)) after = out.findIndex((y) => key(y) === id);
    else if (keep(id)) out.splice(++after, 0, x);
  }
  return out;
}

function strip<T extends object>(x: T): T {
  if (!('private' in x)) return x;
  const { private: _p, ...rest } = x as T & { private?: boolean };
  void _p;
  return rest as T;
}
const mark = <T extends object>(x: T): T => ({ ...x, private: true });

/**
 * Split the practice as the person sees it into the chamber's shared copy and their private part.
 * The shared copy never contains a private record, nor a private case id on a shared client or precedent.
 *
 * `was`: the two parts before this edit. Records that changed place get a stamp, and while nothing says where a record
 * that is in both belongs, its shared copy stays as it is.
 */
export function splitPrivate(db: Db, opts: SplitOptions, was?: { shared: Db; priv: PrivatePart }): { shared: Db; priv: PrivatePart } {
  const pc = privateCaseIds(db);
  const sides = was ? overlaps(was.shared, was.priv) : null;
  const hide = (id: string) => pc.has(id) && sides?.cases.get(id) !== 'both';
  const viaCase = (x: { caseId?: string }) => !!x.caseId && pc.has(x.caseId);
  const own = (x: { private?: boolean; caseId?: string }) => !!x.private || viaCase(x);

  // A client linked to a shared case is shared, whatever its flag says (the case was shared on purpose).
  const sharedClientIds = new Set(db.cases.filter((c) => !pc.has(c.id) && c.clientId).map((c) => c.clientId));
  const clientPrivate = (c: Client) => !!c.private && !sharedClientIds.has(c.id);

  const bookPrivate = (b: Book) => !!b.private || (opts.booksPrivate && b.ownerId === opts.meId);
  const privateBookDocs = new Set(db.books.filter(bookPrivate).map((b) => b.docId).filter((x): x is string => !!x));
  const docPrivate = (d: DocFile) => own(d) || privateBookDocs.has(d.id);

  const links: PrivateLink[] = [];
  const sharedClients: Client[] = [];
  const privClients: Client[] = [];
  for (const c of db.clients) {
    if (clientPrivate(c)) {
      privClients.push(mark(c));
      continue;
    }
    const hidden = c.caseIds.filter(hide);
    if (hidden.length) links.push({ id: `client:${c.id}`, caseIds: hidden });
    sharedClients.push(strip(hidden.length ? { ...c, caseIds: c.caseIds.filter((id) => !hide(id)) } : c));
  }
  const precedents = db.precedents.map((p) => {
    const hidden = (p.caseIds ?? []).filter(hide);
    if (!hidden.length) return p;
    links.push({ id: `precedent:${p.id}`, caseIds: hidden });
    return { ...p, caseIds: p.caseIds.filter((id) => !hide(id)) };
  });

  const part = <T extends object>(rows: T[], isPriv: (x: T) => boolean, flag: boolean) => {
    const shared: T[] = [];
    const priv: T[] = [];
    for (const r of rows) {
      if (isPriv(r)) priv.push(r);
      else shared.push(flag ? strip(r) : r);
    }
    return { shared, priv };
  };

  const cases = part(db.cases, (c) => pc.has(c.id), true);
  const causeList = part(db.causeList, viaCase, false);
  const diary = part(db.diary, own, true);
  const docs = part(db.docs, docPrivate, true);
  const tasks = part(db.tasks, own, true);
  const deadlines = part(db.deadlines, viaCase, false);
  // Money rows the chamber already has stay the chamber's, whoever is looking.
  const mineToKeep = (k: 'fees' | 'expenses') => {
    const chambers = new Set(opts.feesPrivate && was ? rowsOf(was.shared, k).map((x) => rowKey(k, x)) : []);
    return (x: FeeLedger | Expense) => viaCase(x) || (!!opts.feesPrivate && !chambers.has(rowKey(k, x)));
  };
  const fees = part(db.fees, mineToKeep('fees'), false);
  const expenses = part(db.expenses, mineToKeep('expenses'), false);
  const books = part(db.books, bookPrivate, true);
  const userTemplates = part(db.userTemplates ?? [], (x) => !!x.private, true);

  const out: { shared: Db; priv: PrivatePart } = {
    shared: {
      ...db,
      cases: cases.shared,
      clients: sharedClients,
      causeList: causeList.shared,
      diary: diary.shared,
      docs: docs.shared,
      tasks: tasks.shared,
      deadlines: deadlines.shared,
      fees: fees.shared,
      expenses: expenses.shared,
      books: books.shared,
      userTemplates: userTemplates.shared,
      precedents,
    },
    priv: {
      cases: cases.priv,
      clients: privClients,
      causeList: causeList.priv,
      diary: diary.priv,
      // A book's PDF is private because its book is: flag it so it stays private on its own too.
      docs: docs.priv.map((d) => (privateBookDocs.has(d.id) && !d.private ? mark(d) : d)),
      tasks: tasks.priv,
      deadlines: deadlines.priv,
      books: books.priv.map((b) => (b.private ? b : mark(b))),
      fees: fees.priv,
      expenses: expenses.priv,
      userTemplates: userTemplates.priv,
      links,
    },
  };
  if (!was || !sides) return out;
  for (const k of ROW_KEYS) {
    const key = (x: Row) => rowKey(k, x);
    const ids = (p: Db | PrivatePart) => new Set(rowsOf(p, k).map(key));
    const [hadShared, hadMine] = [ids(was.shared), ids(was.priv)];
    const side = (id: string) => sides[k].get(id);
    const put = (p: Db | PrivatePart, rows: Row[]) => void ((p as unknown as Record<string, Row[]>)[k] = rows);
    if (hadMine.size) put(out.shared, rowsOf(out.shared, k).map((x) => (hadMine.has(key(x)) && side(key(x)) !== 'shared' ? moved(x, 'sharedAt', k === 'cases' || k === 'fees' ? opts.seen : undefined) : x)));
    put(out.priv, rowsOf(out.priv, k).map((x) => (hadShared.has(key(x)) && (!hadMine.has(key(x)) || side(key(x)) === 'shared') ? moved(x, 'privateAt') : x)));
    if (![...sides[k].values()].includes('both')) continue;
    const shown = ids(out.priv);
    // The Law Books shelf and its PDFs are never the chamber's.
    const shelf = new Set(k === 'books' ? was.shared.books.filter(bookPrivate).map(key) : k === 'docs' ? privateBookDocs : []);
    put(out.shared, putBack(rowsOf(was.shared, k), rowsOf(out.shared, k), key, (id) => side(id) === 'both' && shown.has(id) && !shelf.has(id)));
  }
  return out;
}

/** The shared copy of a record that was shared after it was private, with what this device changed in the private one before it knew. */
function joinShared(k: RowKey, mine: Row, theirs: Row, base: Row | undefined, seen: string): Row {
  // Two ledgers for one case that grew side by side (the chamber's, and one kept by someone who could not write it), or
  // a case shared by a device that had an older private copy than this one: what is only here is not known there.
  const apart = (k === 'fees' && !theirs.sharedAt) || (theirs.sharedFrom !== undefined && theirs.sharedFrom < seen && !!base && same(base, mine));
  if (!base || apart) return k === 'cases' || k === 'fees' ? withAdded(theirs, mine) : theirs;
  return same(base, mine) ? theirs : (mergeOne(k, base, mine, theirs) as Row);
}

function lay(k: RowKey, shared: Row[], priv: PrivatePart, sides: Map<string, Side>, base: PrivatePart | null, seen: string): Row[] {
  const mine = rowsOf(priv, k);
  if (!mine.length) return shared;
  if (!sides.size) return [...shared, ...mine];
  const key = (x: Row) => rowKey(k, x);
  const [P, S] = [new Map(mine.map((x) => [key(x), x])), new Map(shared.map((x) => [key(x), x]))];
  const old = (id: string) => (base ? rowsOf(base, k).find((x) => key(x) === id) : undefined);
  const out: Row[] = [];
  for (const x of shared) {
    const p = P.get(key(x));
    if (!p) out.push(x);
    else if (sides.get(key(x)) === 'shared') out.push(joinShared(k, p, x, old(key(x)), seen));
  }
  for (const x of mine) {
    const s = S.get(key(x));
    if (!s) out.push(x);
    else if (sides.get(key(x)) !== 'shared') out.push(k === 'cases' || k === 'fees' ? withAdded(x, s) : x);
  }
  return out;
}

function relink<T extends { id: string; caseIds: string[] }>(rows: T[], prefix: string, links: Map<string, string[]>): T[] {
  if (!links.size) return rows;
  return rows.map((r) => {
    const extra = links.get(`${prefix}:${r.id}`);
    if (!extra?.length) return r;
    const add = extra.filter((id) => !r.caseIds.includes(id));
    return add.length ? { ...r, caseIds: [...r.caseIds, ...add] } : r;
  });
}

/**
 * The practice as this person sees it: the chamber's shared copy with their private part laid over it.
 * A record that is in both is shown once. When it was shared after it was private: the shared one, with what this device
 * changed in the private copy meanwhile (`base` is the private part last agreed with the server, `seen` which copy that was). Otherwise the private
 * one (e.g. a colleague's edit brought back a case just made private), with the hearings, work, payments and promises
 * the colleague added.
 */
export function overlayPrivate(shared: Db, priv: PrivatePart, base: PrivatePart | null = null, seen = ''): Db {
  if (isEmptyPrivate(priv)) return shared;
  const links = new Map(priv.links.map((l) => [l.id, l.caseIds]));
  const sides = overlaps(shared, priv);
  const laid = Object.fromEntries(ROW_KEYS.map((k) => [k, lay(k, rowsOf(shared, k), priv, sides[k], base, seen)])) as unknown as Pick<Db, RowKey>;
  return { ...shared, ...laid, clients: relink(laid.clients, 'client', links), precedents: relink(shared.precedents, 'precedent', links) };
}

/** True when saving the practice as it is shown would move something out of the shared copy, or out of the private part. */
export function sharedHoldsPrivate(shared: Db, priv: PrivatePart, opts: SplitOptions): boolean {
  if ((['cases', 'diary', 'tasks', 'docs', 'userTemplates', 'books'] as const).some((k) => rowsOf(shared, k).some((x) => x.private))) return true;
  if (opts.booksPrivate && shared.books.some((b) => b.ownerId === opts.meId)) return true;
  const sides = overlaps(shared, priv);
  if (ROW_KEYS.some((k) => [...sides[k].values()].some((x) => x !== 'both'))) return true;
  const mine = new Set(priv.cases.filter((c) => !sides.cases.has(c.id)).map((c) => c.id));
  return mine.size > 0 && (['fees', 'diary', 'tasks', 'docs'] as const).some((k) => rowsOf(shared, k).some((x) => mine.has(x.caseId ?? '')));
}

export type ScheduleView = 'mine' | 'chamber';

/**
 * The part of the practice a schedule shows.
 *  - mine:    cases assigned to me and my private cases; tasks for me and my private tasks
 *  - chamber: everything shared in the chamber (my private items left out)
 * Other collections are left as they are.
 */
export function scheduleDb(db: Db, view: ScheduleView, meId: string): Db {
  const pc = privateCaseIds(db);
  if (view === 'chamber') {
    return {
      ...db,
      cases: db.cases.filter((c) => !c.private),
      tasks: db.tasks.filter((t) => !t.private && !(t.caseId && pc.has(t.caseId))),
    };
  }
  return {
    ...db,
    cases: db.cases.filter((c) => c.private || c.assignedTo.includes(meId)),
    tasks: db.tasks.filter((t) => t.private || (t.caseId && pc.has(t.caseId)) || t.assigneeId === meId),
  };
}
