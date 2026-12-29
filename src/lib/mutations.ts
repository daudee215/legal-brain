/**
 * Every write to the practice data. Pages call these; they never touch the store directly.
 * Phase 2 swaps the bodies for Supabase calls (with the same signatures).
 *
 * Each edit validates like its add function and runs inside one `updateDb` call, so a rejected edit
 * changes nothing.
 *
 * `private: true` on a case, client, note or task keeps it out of the chamber's shared data (lib/privateSplit.ts):
 * the store sends it only to the person's private store. It means nothing outside a cloud chamber.
 */
import { CASE_CATEGORIES, type Db, type Book, type Case, type CaseCategory, type CaseStatus, type Client, type DiaryEntry, type DocFile, type DraftTemplate, type Expense, type FeeLedger, type FeePayment, type Hearing, type HearingState, type MsgLang, type Precedent, type Task, type TemplateField, type WorkEntry } from '../types';
import { isRealDate, pktDateKey, pktHhmm, pktIso, todayKey } from './dates';
import { isClosed, nextHearingIso, reopenForDate } from './nextHearing';
import { can } from './permissions';
import { autoKeep, changePayment } from './promises';
import { isPrivateItem } from './privateSplit';
import { getDb, uid, updateDb } from './store';
import { nextFileNo, numbersForOldCases } from './workLog';

const nowIso = () => new Date().toISOString();
/** Where an entry of a case is: by its id when it has one (a merge can move it while its form is open), else its place in the list. */
const placeOf = (list: { id?: string }[], index: number, id?: string): number => (id ? list.findIndex((x) => x.id === id) : index);

export function addClient(p: { name: string; phone?: string; city?: string; cnicMasked?: string; private?: boolean }): Client {
  const c: Client = { id: uid('client'), name: p.name.trim(), phone: p.phone?.trim() ?? '', city: p.city?.trim() ?? '', cnicMasked: p.cnicMasked ?? '', caseIds: [] };
  if (p.private) c.private = true;
  if (!c.name) throw new Error('Client name is required');
  updateDb((db) => void db.clients.push(c));
  return c;
}

/** Correct a client's details. The CNIC is kept masked, as entered — never in full. */
export function updateClient(id: string, p: { name?: string; phone?: string; city?: string; cnicMasked?: string; msgLang?: MsgLang }) {
  const patch: Partial<Client> = {};
  if (p.name !== undefined) {
    patch.name = p.name.trim();
    if (!patch.name) throw new Error('Client name is required');
  }
  if (p.phone !== undefined) patch.phone = p.phone.trim();
  if (p.city !== undefined) patch.city = p.city.trim();
  if (p.cnicMasked !== undefined) patch.cnicMasked = p.cnicMasked.trim();
  if (p.msgLang !== undefined) patch.msgLang = p.msgLang === 'both' ? undefined : p.msgLang;
  updateDb((db) => {
    const c = db.clients.find((x) => x.id === id);
    if (!c) throw new Error('Client not found');
    Object.assign(c, patch);
  });
}

/** Remove a client. Their cases stay, with no client linked. */
export function deleteClient(id: string) {
  updateDb((db) => {
    if (!db.clients.some((x) => x.id === id)) throw new Error('Client not found');
    db.clients = db.clients.filter((x) => x.id !== id);
    db.cases.forEach((c) => {
      if (c.clientId === id) c.clientId = '';
    });
  });
}

export function addCase(p: {
  title: string;
  caseNo: string;
  category: CaseCategory;
  courtId: string;
  clientId?: string;
  nextHearing?: string;
  judge?: string;
  stage?: string;
  filedOn?: string;
  assignedTo?: string[];
  /** Only the person adding it will see it (with everything that belongs to it). */
  private?: boolean;
}): Case {
  if (!p.title.trim()) throw new Error('Case title is required');
  if (p.filedOn && !isRealDate(p.filedOn)) throw new Error('Filing date is not a valid date');
  if (p.nextHearing && !isRealDate(p.nextHearing)) throw new Error('Next hearing is not a valid date');
  const db0 = getDb();
  const c: Case = {
    id: uid('case'),
    chamberId: db0.chamber.id,
    caseNo: p.caseNo.trim(),
    title: p.title.trim(),
    category: p.category,
    courtId: p.courtId,
    judge: p.judge?.trim() ?? '',
    stage: p.stage?.trim() || 'Fresh',
    status: 'pending',
    filedOn: p.filedOn || todayKey(),
    nextHearing: p.nextHearing || undefined,
    clientId: p.clientId ?? '',
    assignedTo: p.assignedTo ?? [db0.me.id],
    hearings: [],
  };
  if (!p.filedOn) c.filedOnUnknown = true;
  if (p.private) c.private = true;
  updateDb((db) => {
    c.fileNo = nextFileNo(db.cases, Number(c.filedOn.slice(0, 4)) || new Date().getFullYear());
    db.cases.push(c);
    const cl = db.clients.find((x) => x.id === c.clientId);
    if (cl && !cl.caseIds.includes(c.id)) cl.caseIds.push(c.id);
  });
  return c;
}

const fileNoTaken = (cases: Case[], id: string, no: string) => cases.find((x) => x.id !== id && x.fileNo === no);

/** Another case that has the file number `no` (two people can be given the same one before they sync), and the next free number. */
export function sameFileNo(id: string, no: string | undefined): { title: string; free: string } | null {
  const { cases } = getDb();
  const other = no ? fileNoTaken(cases, id, no) : undefined;
  return other ? { title: other.title, free: nextFileNo(cases, Number(no!.slice(0, 4)) || Number(todayKey().slice(0, 4))) } : null;
}

/**
 * Change a case's details (title, number, court, judge, dates, client, team, status…). Validates like
 * `addCase`, trims text, and keeps each client's `caseIds` in step when the case moves to another client.
 * Pass only what changed, so an edit never undoes what someone else changed meanwhile. A closed case given a
 * new hearing date is open again; a case closed here is no longer waiting for its next hearing. The hearing history is corrected with `updateHearing` / `deleteHearing`, never here.
 */
export function updateCase(id: string, patch: Partial<Omit<Case, 'id' | 'hearings'>>): Case {
  const p = { ...patch };
  if (p.title !== undefined) {
    p.title = p.title.trim();
    if (!p.title) throw new Error('Case title is required');
  }
  if (p.caseNo !== undefined) p.caseNo = p.caseNo.trim();
  if (p.judge !== undefined) p.judge = p.judge.trim();
  if (p.stage !== undefined) p.stage = p.stage.trim() || 'Fresh';
  if (p.category !== undefined && !CASE_CATEGORIES.includes(p.category)) throw new Error('Pick a category');
  if (p.fileNo !== undefined) p.fileNo = p.fileNo.trim();
  if (p.result !== undefined) p.result = p.result.trim();
  if (p.filedOn !== undefined && !isRealDate(p.filedOn)) throw new Error('Filing date is not a valid date');
  if (p.nextHearing && !isRealDate(p.nextHearing)) throw new Error('Next hearing is not a valid date');
  if (p.assignedTo !== undefined && p.assignedTo.length === 0) throw new Error('Assign at least one member');
  let saved: Case | undefined;
  updateDb((db) => {
    const c = db.cases.find((x) => x.id === id);
    if (!c) throw new Error('Case not found');
    if (p.fileNo !== undefined && p.fileNo !== c.fileNo) {
      if (!p.fileNo) throw new Error('File number is required');
      const other = fileNoTaken(db.cases, id, p.fileNo);
      if (other) throw new Error(`That file number is already used by ${other.title}`);
    }
    if (p.courtId !== undefined && !db.courts.some((x) => x.id === p.courtId)) throw new Error('Pick the court');
    if (p.clientId && !db.clients.some((x) => x.id === p.clientId)) throw new Error('Client not found');
    const before = c.clientId;
    const hearingWas = c.nextHearing;
    const wasClosed = isClosed(c);
    Object.assign(c, p);
    if ('nextHearing' in p && !p.nextHearing) delete c.nextHearing;
    if ('result' in p && !p.result) delete c.result;
    if (isClosed(c) && !wasClosed && !('nextHearing' in p)) {
      // As when an outcome closes it; a date already past, never written up, is kept as the record of that day.
      const day = pktDateKey(c.nextHearing ?? '');
      if (!day || day >= todayKey()) delete c.nextHearing;
    }
    if (p.nextHearing && p.status === undefined) reopenForDate(c, hearingWas);
    if (p.filedOn !== undefined) delete c.filedOnUnknown;
    if (p.private === false) {
      delete c.private;
      // Sharing a case shares its client too, so colleagues see who it is for.
      const cl = db.clients.find((x) => x.id === c.clientId);
      if (cl?.private) delete cl.private;
    }
    if (p.clientId !== undefined && p.clientId !== before) {
      const old = db.clients.find((x) => x.id === before);
      if (old) old.caseIds = old.caseIds.filter((x) => x !== id);
      const cl = db.clients.find((x) => x.id === c.clientId);
      if (cl && !cl.caseIds.includes(id)) cl.caseIds.push(id);
    }
    saved = c;
  });
  return saved!;
}

/** Give every case without a chamber file number one, oldest filing first. Returns how many were numbered. */
export function numberOldCases(): number {
  let n = 0;
  updateDb((db) => {
    const nos = numbersForOldCases(db.cases);
    for (const c of db.cases) {
      const no = nos.get(c.id);
      if (no) {
        c.fileNo = no;
        n++;
      }
    }
  });
  return n;
}

/** Log time spent on a case. `minutes` between 1 and 24 hours; the note says what was done. */
export function addWork(caseId: string, p: { date: string; minutes: number; note: string }): WorkEntry {
  if (!isRealDate(p.date)) throw new Error('Pick the date');
  if (!Number.isInteger(p.minutes) || p.minutes < 1 || p.minutes > 24 * 60) throw new Error('Time spent should be between 1 minute and 24 hours');
  const note = p.note.trim();
  if (!note) throw new Error('Say what was done');
  const w: WorkEntry = { id: uid('work'), date: p.date.slice(0, 10), minutes: p.minutes, note, by: getDb().me.id };
  updateDb((db) => {
    const c = db.cases.find((x) => x.id === caseId);
    if (!c) throw new Error('Case not found');
    c.work = [...(c.work ?? []), w];
  });
  return w;
}

export function deleteWork(caseId: string, workId: string) {
  updateDb((db) => {
    const c = db.cases.find((x) => x.id === caseId);
    if (!c) throw new Error('Case not found');
    c.work = (c.work ?? []).filter((w) => w.id !== workId);
    if (c.work.length === 0) delete c.work;
  });
}

/**
 * A note, task or file that was private (on its own or through its case) stays private after an edit
 * that would otherwise make it shared by accident (moved to a shared case, or its private case deleted).
 */
function keepPrivate(x: { private?: boolean; caseId?: string }, wasPrivate: boolean, db: Db) {
  if (wasPrivate && !isPrivateItem(x, db)) x.private = true;
}

/**
 * Remove a case with its hearings, fees, expenses, deadlines and cause-list entries. Its notes, tasks and files
 * stay, linked to no case. No screen calls this yet: who may delete a case is for the owner to decide.
 */
export function deleteCase(id: string) {
  updateDb((db) => {
    const gone = db.cases.find((c) => c.id === id);
    for (const x of [...db.diary, ...db.tasks, ...db.docs]) {
      if (x.caseId !== id) continue;
      // What belonged to a private case stays private once the case is gone.
      if (gone?.private) x.private = true;
      delete x.caseId;
    }
    db.expenses = db.expenses.filter((e) => e.caseId !== id);
    db.precedents.forEach((p) => (p.caseIds = (p.caseIds ?? []).filter((x) => x !== id)));
    db.cases = db.cases.filter((c) => c.id !== id);
    db.clients.forEach((cl) => (cl.caseIds = cl.caseIds.filter((x) => x !== id)));
    db.causeList = db.causeList.filter((e) => e.caseId !== id);
    db.fees = db.fees.filter((f) => f.caseId !== id);
    db.deadlines = db.deadlines.filter((d) => d.caseId !== id);
  });
}

export interface Outcome {
  date: string;
  proceedings: string;
  nextDate?: string;
  stage?: string;
  status?: CaseStatus;
  result?: string;
  authorId: string;
}

const stateOf = (c: Case): HearingState => ({
  status: c.status,
  stage: c.stage,
  ...(c.nextHearing ? { nextHearing: c.nextHearing } : {}),
  ...(c.result ? { result: c.result } : {}),
});

/** Put back what an outcome replaced, except anything changed again since. */
function putBack(s: HearingState, undo: NonNullable<Hearing['undo']>) {
  const { before, after } = undo;
  if (s.status === after.status) s.status = before.status;
  if (s.stage === after.stage) s.stage = before.stage;
  if (pktDateKey(s.nextHearing ?? '') === pktDateKey(after.nextHearing ?? '')) {
    if (before.nextHearing) s.nextHearing = before.nextHearing;
    else delete s.nextHearing;
  }
  if (s.result === after.result) {
    if (before.result) s.result = before.result;
    else delete s.result;
  }
}

/** What happened at a hearing: adds it to the history, moves the next date, notes it in the diary. */
export function recordOutcome(caseId: string, o: Outcome) {
  if (!o.proceedings.trim()) throw new Error('Write what happened at the hearing');
  if (!isRealDate(o.date)) throw new Error('Hearing date is not a valid date');
  if (o.nextDate && !isRealDate(o.nextDate)) throw new Error('Next date is not a valid date');
  if (pktDateKey(o.date) > todayKey()) throw new Error('This hearing has not happened yet');
  if (o.nextDate && pktDateKey(o.nextDate) < pktDateKey(o.date)) throw new Error('Next date is before the hearing date');
  updateDb((db) => {
    const c = db.cases.find((x) => x.id === caseId);
    if (!c) throw new Error('Case not found');
    const before = stateOf(c);
    if (o.stage?.trim()) c.stage = o.stage.trim();
    const closed = o.status === 'decided' || o.status === 'disposed';
    c.status = o.status ?? (o.nextDate ? 'adjourned' : c.status);
    c.nextHearing = closed ? undefined : o.nextDate || undefined;
    if (o.result?.trim()) c.result = o.result.trim();
    else if (closed && !isClosed(before)) delete c.result; // left from before the case was opened again
    c.hearings.push({ id: uid('hr'), date: o.date, proceedings: o.proceedings.trim(), nextDate: o.nextDate || undefined, undo: { before, after: stateOf(c) } });
    // Someone who may record outcomes but not write in the diary: the note would only be undone again.
    if (!can(db.me.role, 'diary.write')) return;
    db.diary.push({
      id: uid('diary'),
      date: nowIso(),
      caseId,
      authorId: o.authorId,
      text: `${o.proceedings.trim()}${o.nextDate && !closed ? ` — next date ${o.nextDate.slice(0, 10)}` : ''}`,
    });
  });
}

/**
 * Correct a hearing already in a case's history (`index` is its place in `case.hearings`, `id` its id when it has one).
 * When the case's next date came from this hearing (the same day; its time may have been changed since), it moves
 * with the corrected next date and keeps its time. A next date added to the latest hearing of a case that has none
 * becomes the case's next hearing, and the case is open again.
 */
export function updateHearing(caseId: string, index: number, p: { date?: string; proceedings?: string; nextDate?: string }, id?: string) {
  if (p.proceedings !== undefined && !p.proceedings.trim()) throw new Error('Write what happened at the hearing');
  if (p.date !== undefined && !isRealDate(p.date)) throw new Error('Hearing date is required');
  if (p.nextDate && !isRealDate(p.nextDate)) throw new Error('Next date is not a valid date');
  updateDb((db) => {
    const c = db.cases.find((x) => x.id === caseId);
    if (!c) throw new Error('Case not found');
    index = placeOf(c.hearings, index, id);
    const h = c.hearings[index];
    if (!h) throw new Error('Hearing not found');
    const next: Hearing = {
      ...(h.id ? { id: h.id } : {}),
      date: p.date ?? h.date,
      proceedings: p.proceedings !== undefined ? p.proceedings.trim() : h.proceedings,
      nextDate: 'nextDate' in p ? p.nextDate || undefined : h.nextDate,
    };
    if (pktDateKey(next.date) > todayKey() && pktDateKey(next.date) !== pktDateKey(h.date)) throw new Error('This hearing has not happened yet');
    const day = pktDateKey(next.nextDate ?? '');
    const wasDay = pktDateKey(h.nextDate ?? '');
    if (day && day < pktDateKey(next.date)) throw new Error('Next date is before the hearing date');
    if (!next.nextDate) delete next.nextDate;
    if (h.undo) next.undo = h.undo;
    const latest = c.hearings.every((x, i) => i === index || pktDateKey(x.date) <= pktDateKey(next.date));
    // What this hearing did to the case, kept true to the correction so that deleting it later still puts the case back.
    const undone = (after: Partial<HearingState>) => {
      if (next.undo) next.undo = { ...next.undo, after: { ...next.undo.after, ...after } };
    };
    // The outcome recorded after it remembers the case as this one left it, and gives that back when it is deleted.
    const kept = c.hearings[index + 1]?.undo?.before;
    if (!isClosed(c) && h.nextDate && c.nextHearing && pktDateKey(c.nextHearing) === wasDay && day !== wasDay) {
      if (day) c.nextHearing = nextHearingIso(day, c.nextHearing);
      else delete c.nextHearing;
      undone({ nextHearing: c.nextHearing });
    } else if (kept?.nextHearing && wasDay && day !== wasDay && pktDateKey(kept.nextHearing) === wasDay) {
      if (day) kept.nextHearing = nextHearingIso(day, kept.nextHearing);
      else delete kept.nextHearing;
      undone({ nextHearing: kept.nextHearing });
    } else if (!h.nextDate && !c.nextHearing && latest && day >= todayKey()) {
      if (isClosed(c)) {
        // The outcome that closed the case was the mistake, so its result goes too.
        if (h.undo?.before.result) c.result = h.undo.before.result;
        else delete c.result;
      }
      c.nextHearing = next.nextDate;
      c.status = 'adjourned';
      undone({ nextHearing: c.nextHearing, status: c.status, result: c.result });
    }
    c.hearings[index] = next;
  });
}

/**
 * Remove a wrongly recorded hearing from a case's history, and put back the next date, status, stage and result
 * it replaced unless they were changed since. Entries saved before that was remembered leave the case as it is.
 */
export function deleteHearing(caseId: string, index: number, id?: string): Case {
  let saved: Case | undefined;
  updateDb((db) => {
    const c = db.cases.find((x) => x.id === caseId);
    if (!c) throw new Error('Case not found');
    index = placeOf(c.hearings, index, id);
    if (!c.hearings[index]) throw new Error('Hearing not found');
    const [gone] = c.hearings.splice(index, 1);
    if (gone.undo) {
      // An outcome recorded after it holds on to the case as this one left it.
      const later = c.hearings[index];
      if (!later) putBack(c, gone.undo);
      else if (later.undo) putBack(later.undo.before, gone.undo);
    }
    saved = c;
  });
  return saved!;
}

export function addDiary(p: { text: string; authorId: string; caseId?: string; date?: string; private?: boolean }): DiaryEntry {
  if (!p.text.trim()) throw new Error('Note is empty');
  if (p.date !== undefined && !isRealDate(p.date)) throw new Error('Note date is not a valid date');
  const e: DiaryEntry = { id: uid('diary'), date: p.date ?? nowIso(), text: p.text.trim(), authorId: p.authorId, caseId: p.caseId };
  if (p.private) e.private = true;
  updateDb((db) => void db.diary.push(e));
  return e;
}

/** Correct a diary note's text, its day (its time stays) or the case it belongs to (pass `caseId: ''` to unlink it). */
export function updateDiary(id: string, p: { text?: string; date?: string; caseId?: string; private?: boolean }) {
  if (p.text !== undefined && !p.text.trim()) throw new Error('Note is empty');
  if (p.date !== undefined && !isRealDate(p.date)) throw new Error('Note date is not a valid date');
  updateDb((db) => {
    const e = db.diary.find((x) => x.id === id);
    if (!e) throw new Error('Note not found');
    const was = isPrivateItem(e, db);
    if (p.text !== undefined) e.text = p.text.trim();
    if (p.date && pktDateKey(p.date) !== pktDateKey(e.date)) {
      const day = pktDateKey(p.date);
      e.date = e.date.length > 10 ? new Date(pktIso(day, pktHhmm(e.date))).toISOString() : day;
    }
    if ('caseId' in p) {
      if (p.caseId && p.caseId !== e.caseId && !db.cases.some((c) => c.id === p.caseId)) throw new Error('Case not found');
      if (p.caseId) e.caseId = p.caseId;
      else delete e.caseId;
    }
    if (p.private !== undefined) {
      if (p.private) e.private = true;
      else delete e.private;
    } else keepPrivate(e, was, db);
  });
}

export function deleteDiary(id: string) {
  updateDb((db) => {
    if (!db.diary.some((x) => x.id === id)) throw new Error('Note not found');
    db.diary = db.diary.filter((x) => x.id !== id);
  });
}

/** The highest receipt number given on a case. A payment from before the number was stored has that of its place in the list. */
const lastReceipt = (f: FeeLedger) => Math.max(f.lastReceipt ?? 0, ...f.payments.map((p, i) => p.no ?? i + 1));

export function upsertFee(caseId: string, agreed: number) {
  if (!(agreed >= 0)) throw new Error('Fee must be a positive amount');
  updateDb((db) => {
    const f = db.fees.find((x) => x.caseId === caseId);
    if (f) f.agreed = agreed;
    else db.fees.push({ caseId, agreed, payments: [] });
  });
}

/** Record money received. `promiseId`: the promise it was paid against ("Mark received"), kept when the payment covers it. */
export function addPayment(caseId: string, p: Omit<FeePayment, 'id' | 'no'>, promiseId?: string) {
  if (!(p.amount > 0)) throw new Error('Amount must be more than zero');
  if (!isRealDate(p.date)) throw new Error('Payment date is required');
  updateDb((db) => {
    let f = db.fees.find((x) => x.caseId === caseId);
    if (!f) {
      f = { caseId, agreed: 0, payments: [] };
      db.fees.push(f);
    }
    f.lastReceipt = lastReceipt(f) + 1;
    f.payments.push({ ...p, id: uid('pay'), no: f.lastReceipt });
    const promise = f.promises?.find((x) => x.id === promiseId && !x.keptOn);
    if (promise && p.amount >= promise.amount) promise.keptOn = p.date.slice(0, 10);
    if (f.promises?.length) f.promises = autoKeep(f);
  });
}

export const PAYMENT_MODES: FeePayment['mode'][] = ['Cash', 'Cheque', 'Bank transfer', 'Online'];

/** Correct a recorded payment (`index` is its place in the ledger's `payments`, `id` its id when it has one). Its receipt number stays. */
export function updatePayment(caseId: string, index: number, p: Omit<FeePayment, 'id' | 'no'>, id?: string) {
  if (!(p.amount > 0)) throw new Error('Amount must be more than zero');
  if (!isRealDate(p.date)) throw new Error('Payment date is required');
  if (!PAYMENT_MODES.includes(p.mode)) throw new Error('Pick how it was paid');
  updateDb((db) => {
    const f = db.fees.find((x) => x.caseId === caseId);
    index = placeOf(f?.payments ?? [], index, id);
    const old = f?.payments[index];
    if (!f || !old) throw new Error('Payment not found');
    const next: FeePayment = { ...(old.id ? { id: old.id } : {}), no: old.no ?? index + 1, date: p.date, amount: p.amount, mode: p.mode };
    const note = p.note?.trim();
    if (note) next.note = note;
    Object.assign(f, changePayment(f, index, next));
  });
}

/** Remove a wrongly recorded payment. The other receipts keep their numbers, and its own is not used again. */
export function deletePayment(caseId: string, index: number, id?: string) {
  updateDb((db) => {
    const f = db.fees.find((x) => x.caseId === caseId);
    index = placeOf(f?.payments ?? [], index, id);
    if (!f?.payments[index]) throw new Error('Payment not found');
    f.lastReceipt = lastReceipt(f);
    // The older payments after it move up a place, so theirs is written down now.
    f.payments.forEach((p, i) => {
      if (i > index) p.no ??= i + 1;
    });
    Object.assign(f, changePayment(f, index));
  });
}

export function addExpense(p: Omit<Expense, 'id' | 'reimbursed'> & { reimbursed?: boolean }): Expense {
  if (!(p.amount > 0)) throw new Error('Amount must be more than zero');
  if (!isRealDate(p.date)) throw new Error('Date is required');
  const e: Expense = { ...p, id: uid('exp'), reimbursed: p.reimbursed ?? false };
  updateDb((db) => void db.expenses.push(e));
  return e;
}

export function setExpenseReimbursed(id: string, reimbursed: boolean) {
  updateDb((db) => {
    const e = db.expenses.find((x) => x.id === id);
    if (e) e.reimbursed = reimbursed;
  });
}

export const EXPENSE_KINDS: Expense['kind'][] = ['Court fee', 'Stamp paper', 'Photocopies', 'Certified copy', 'Travel', 'Munshi', 'Other'];

export function updateExpense(id: string, p: Partial<Pick<Expense, 'date' | 'amount' | 'kind' | 'note' | 'reimbursed'>>) {
  if (p.amount !== undefined && !(p.amount > 0)) throw new Error('Amount must be more than zero');
  if (p.date !== undefined && !isRealDate(p.date)) throw new Error('Date is required');
  if (p.kind !== undefined && !EXPENSE_KINDS.includes(p.kind)) throw new Error('Pick the kind of expense');
  updateDb((db) => {
    const e = db.expenses.find((x) => x.id === id);
    if (!e) throw new Error('Expense not found');
    if (p.date !== undefined) e.date = p.date;
    if (p.amount !== undefined) e.amount = p.amount;
    if (p.kind !== undefined) e.kind = p.kind;
    if (p.reimbursed !== undefined) e.reimbursed = p.reimbursed;
    if ('note' in p) {
      const note = p.note?.trim();
      if (note) e.note = note;
      else delete e.note;
    }
  });
}

export function deleteExpense(id: string) {
  updateDb((db) => {
    if (!db.expenses.some((x) => x.id === id)) throw new Error('Expense not found');
    db.expenses = db.expenses.filter((x) => x.id !== id);
  });
}

export function addTask(p: { title: string; assigneeId: string; caseId?: string; due?: string; private?: boolean }): Task {
  if (!p.title.trim()) throw new Error('Task is empty');
  if (p.due && !isRealDate(p.due)) throw new Error('Due date is not a valid date');
  const t: Task = { id: uid('task'), title: p.title.trim(), assigneeId: p.assigneeId, caseId: p.caseId, due: p.due, done: false, createdAt: nowIso() };
  if (p.private) t.private = true;
  updateDb((db) => void db.tasks.push(t));
  return t;
}

export function setTaskDone(id: string, done: boolean) {
  updateDb((db) => {
    const t = db.tasks.find((x) => x.id === id);
    if (t) t.done = done;
  });
}

/** Change a task's wording, who does it, its case or its due date (pass '' to clear the case or due date). */
export function updateTask(id: string, p: { title?: string; assigneeId?: string; caseId?: string; due?: string; private?: boolean }) {
  if (p.title !== undefined && !p.title.trim()) throw new Error('Task is empty');
  if (p.due && !isRealDate(p.due)) throw new Error('Due date is not a valid date');
  updateDb((db) => {
    const t = db.tasks.find((x) => x.id === id);
    if (!t) throw new Error('Task not found');
    const was = isPrivateItem(t, db);
    if (p.assigneeId !== undefined && !db.chamber.members.some((m) => m.id === p.assigneeId)) throw new Error('Pick who will do it');
    if (p.caseId && p.caseId !== t.caseId && !db.cases.some((c) => c.id === p.caseId)) throw new Error('Case not found');
    if (p.title !== undefined) t.title = p.title.trim();
    if (p.assigneeId !== undefined) t.assigneeId = p.assigneeId;
    if ('caseId' in p) {
      if (p.caseId) t.caseId = p.caseId;
      else delete t.caseId;
    }
    if ('due' in p) {
      if (p.due) t.due = p.due.slice(0, 10);
      else delete t.due;
    }
    if (p.private !== undefined) {
      if (p.private) t.private = true;
      else delete t.private;
    } else keepPrivate(t, was, db);
  });
}

export function deleteTask(id: string) {
  updateDb((db) => void (db.tasks = db.tasks.filter((t) => t.id !== id)));
}

export function addPrecedent(p: Omit<Precedent, 'id'>): Precedent {
  if (!p.citation.trim()) throw new Error('Citation is required');
  const x: Precedent = { ...p, id: uid('prec') };
  updateDb((db) => void db.precedents.push(x));
  return x;
}

export function deletePrecedent(id: string) {
  updateDb((db) => void (db.precedents = db.precedents.filter((p) => p.id !== id)));
}

/**
 * Rename a document or move it to another folder / case. Only the row's metadata changes: the stored
 * bytes, `blobKey` and `storagePath` stay exactly where they are. A dropped file extension is put back.
 * A private file stays private when moved, unless `private: false` shares it on purpose.
 */
export function updateDocument(id: string, p: { name?: string; folder?: string; caseId?: string; private?: boolean }) {
  updateDb((db) => {
    const d = db.docs.find((x) => x.id === id);
    if (!d) throw new Error('Document not found');
    const was = isPrivateItem(d, db);
    let name: string | undefined;
    if (p.name !== undefined) {
      name = p.name.trim().replace(/[\\/]+/g, '-');
      if (!name) throw new Error('File name is required');
      const ext = /\.[A-Za-z0-9]{1,6}$/.exec(d.name)?.[0];
      if (ext && !name.toLowerCase().endsWith(ext.toLowerCase())) name += ext;
    }
    if (p.folder !== undefined && !p.folder.trim()) throw new Error('Pick a folder');
    if (p.caseId && p.caseId !== d.caseId && !db.cases.some((c) => c.id === p.caseId)) throw new Error('Case not found');
    if (name !== undefined) d.name = name;
    if (p.folder !== undefined) d.folder = p.folder.trim();
    if ('caseId' in p) {
      if (p.caseId) d.caseId = p.caseId;
      else delete d.caseId;
    }
    if (p.private !== undefined) {
      if (p.private) d.private = true;
      else delete d.private;
    } else keepPrivate(d, was, db);
  });
}

/** Correct a law book's title, author or page count. The PDF itself is not touched. */
export function updateBook(id: string, p: { title?: string; author?: string; pages?: number }) {
  if (p.title !== undefined && !p.title.trim()) throw new Error('Book title is required');
  if (p.pages !== undefined && !(Number.isInteger(p.pages) && p.pages >= 0)) throw new Error('Pages must be a whole number');
  updateDb((db) => {
    const b: Book | undefined = db.books.find((x) => x.id === id);
    if (!b) throw new Error('Book not found');
    if (p.title !== undefined) b.title = p.title.trim();
    if (p.author !== undefined) b.author = p.author.trim();
    if (p.pages !== undefined) b.pages = p.pages;
  });
}

// ── Drafting templates made from a member's own draft ────────────────────────

const FIELD_TYPES: TemplateField['type'][] = ['text', 'date', 'textarea'];
const FIELD_TAG = /\{\{\s*([\w.-]+)\s*\}\}/g;

/** Check and tidy a template's details; throws a message the form can show. */
function cleanTemplate(p: { title: string; category: CaseCategory; court: string; fields: TemplateField[]; body: string }) {
  const title = p.title.trim();
  if (!title) throw new Error('Give the template a title');
  if (title.length > 200) throw new Error('Title is too long (200 characters at most)');
  if (!CASE_CATEGORIES.includes(p.category)) throw new Error('Pick a category');
  const body = p.body.replace(/\r\n?/g, '\n');
  if (!body.trim()) throw new Error('The draft is empty');
  if (body.length > 200_000) throw new Error('This draft is too long for a template (200,000 characters at most)');
  const used = [...new Set([...body.matchAll(FIELD_TAG)].map((m) => m[1]))];
  const fields: TemplateField[] = [];
  // One field per {{key}} in the body, in order of first use; labels and kinds kept from what was given.
  for (const key of used) {
    const f = p.fields.find((x) => x.key === key);
    const label = (f?.label ?? '').trim().slice(0, 120) || key.replace(/[_.-]+/g, ' ');
    fields.push({ key, label, type: f && FIELD_TYPES.includes(f.type) ? f.type : 'text' });
  }
  return { title, category: p.category, court: p.court.trim().slice(0, 200), fields, body };
}

/**
 * Save a draft as one of the practice's own templates. `private: true` keeps it only for its maker
 * (in a chamber; it means nothing on a device practice).
 */
export function addTemplate(p: { title: string; category: CaseCategory; court: string; fields: TemplateField[]; body: string; private?: boolean }): DraftTemplate {
  const c = cleanTemplate(p);
  const t: DraftTemplate = { id: uid('tpl'), ...c, ownerId: getDb().me.id, updatedAt: nowIso() };
  if (p.private) t.private = true;
  updateDb((db) => {
    db.userTemplates = [...(db.userTemplates ?? []), t];
  });
  return t;
}

/** Change one of the practice's own templates. The built-in templates cannot be changed. */
export function updateTemplate(
  id: string,
  patch: Partial<{ title: string; category: CaseCategory; court: string; fields: TemplateField[]; body: string; private: boolean }>,
) {
  updateDb((db) => {
    const t = (db.userTemplates ?? []).find((x) => x.id === id);
    if (!t) throw new Error(db.templates.some((x) => x.id === id) ? 'Built-in templates cannot be changed' : 'Template not found');
    const c = cleanTemplate({
      title: patch.title ?? t.title,
      category: patch.category ?? t.category,
      court: patch.court ?? t.court,
      fields: patch.fields ?? t.fields,
      body: patch.body ?? t.body,
    });
    Object.assign(t, c, { updatedAt: nowIso() });
    if (patch.private === true) t.private = true;
    if (patch.private === false) delete t.private;
  });
}

/** Remove one of the practice's own templates. The built-in templates cannot be removed. */
export function deleteTemplate(id: string) {
  updateDb((db) => {
    if (!(db.userTemplates ?? []).some((x) => x.id === id)) {
      throw new Error(db.templates.some((x) => x.id === id) ? 'Built-in templates cannot be removed' : 'Template not found');
    }
    db.userTemplates = (db.userTemplates ?? []).filter((x) => x.id !== id);
  });
}
