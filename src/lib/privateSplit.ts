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
 * Pure functions only: no storage, no React.
 */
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

const feeKey = (f: FeeLedger) => f.caseId;
const causeKey = (e: CauseListEntry) => `${e.date}|${e.caseId}`;
const byId = (x: { id: string }) => x.id;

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
 */
export function splitPrivate(db: Db, opts: SplitOptions): { shared: Db; priv: PrivatePart } {
  const pc = privateCaseIds(db);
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
    const hidden = c.caseIds.filter((id) => pc.has(id));
    if (hidden.length) links.push({ id: `client:${c.id}`, caseIds: hidden });
    sharedClients.push(strip(hidden.length ? { ...c, caseIds: c.caseIds.filter((id) => !pc.has(id)) } : c));
  }
  const precedents = db.precedents.map((p) => {
    const hidden = (p.caseIds ?? []).filter((id) => pc.has(id));
    if (!hidden.length) return p;
    links.push({ id: `precedent:${p.id}`, caseIds: hidden });
    return { ...p, caseIds: p.caseIds.filter((id) => !pc.has(id)) };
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
  const fees = part(db.fees, viaCase, false);
  const expenses = part(db.expenses, viaCase, false);
  const books = part(db.books, bookPrivate, true);
  const userTemplates = part(db.userTemplates ?? [], (x) => !!x.private, true);

  return {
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
}

function lay<T>(shared: T[], priv: T[], key: (x: T) => string): T[] {
  if (!priv.length) return shared;
  const mine = new Set(priv.map(key));
  return [...shared.filter((x) => !mine.has(key(x))), ...priv];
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
 * When a record is in both (e.g. a colleague's edit brought back a case just made private), the private one wins.
 */
export function overlayPrivate(shared: Db, priv: PrivatePart): Db {
  if (isEmptyPrivate(priv)) return shared;
  const links = new Map(priv.links.map((l) => [l.id, l.caseIds]));
  return {
    ...shared,
    cases: lay(shared.cases, priv.cases, byId),
    clients: lay(relink(shared.clients, 'client', links), priv.clients, byId),
    causeList: lay(shared.causeList, priv.causeList, causeKey),
    diary: lay(shared.diary, priv.diary, byId),
    docs: lay(shared.docs, priv.docs, byId),
    tasks: lay(shared.tasks, priv.tasks, byId),
    deadlines: lay(shared.deadlines, priv.deadlines, byId),
    fees: lay(shared.fees, priv.fees, feeKey),
    expenses: lay(shared.expenses, priv.expenses, byId),
    books: lay(shared.books, priv.books, byId),
    userTemplates: lay(shared.userTemplates ?? [], priv.userTemplates, byId),
    precedents: relink(shared.precedents, 'precedent', links),
  };
}

/** True when the shared copy still holds something that belongs in the private part (to move it out). */
export function sharedHoldsPrivate(shared: Db, priv: PrivatePart, opts: SplitOptions): boolean {
  const ids = (rows: { id: string }[]) => new Set(rows.map((x) => x.id));
  const pcases = ids(priv.cases);
  if (shared.cases.some((c) => c.private || pcases.has(c.id))) return true;
  if (shared.diary.some((x) => x.private) || shared.tasks.some((x) => x.private) || shared.docs.some((x) => x.private)) return true;
  if ((shared.userTemplates ?? []).some((x) => x.private)) return true;
  if (shared.books.some((b) => b.private || (opts.booksPrivate && b.ownerId === opts.meId))) return true;
  const pdiary = ids(priv.diary);
  const ptasks = ids(priv.tasks);
  const pdocs = ids(priv.docs);
  return shared.diary.some((x) => pdiary.has(x.id)) || shared.tasks.some((x) => ptasks.has(x.id)) || shared.docs.some((x) => pdocs.has(x.id));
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
