/** Moving something between the chamber and a person's private store while their other devices still hold the old copy. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSamplePractice } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import type { DiaryEntry, Task } from '../../src/types';
import { device, installDevices, removeDevices, server, type Device } from './devices';

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-20T08:00:00Z') });
  installDevices();
});
const open: Device[] = [];
afterEach(() => {
  open.splice(0).forEach((d) => d.run(() => d.sync.stopSync()));
  removeDevices();
  vi.useRealTimers();
});
const wait = (ms = 3000) => vi.advanceTimersByTimeAsync(ms);
const chamber = (members?: Parameters<typeof server>[2]) => {
  const { data, billing } = splitDb(buildSamplePractice());
  return server({ ...data, books: [] }, billing, members);
};
async function phoneAndLaptop(srv = chamber(), user = 'm1') {
  const [phone, laptop] = [await device(), await device()];
  open.push(phone, laptop);
  await phone.open(srv, user);
  await laptop.open(srv, user);
  await wait();
  return { srv, phone, laptop };
}
/** A private case with a note, a private note, a private task and a private file, made on the phone and known to the laptop. */
async function withPrivate() {
  const w = await phoneAndLaptop();
  const ids = w.phone.run(() => {
    const c = w.phone.edit.addCase({ title: 'Quiet matter', caseNo: '', category: 'Civil', courtId: 'lhc', private: true });
    const t = w.phone.edit.addTask({ title: 'Quiet task', assigneeId: 'm1', private: true });
    const n = w.phone.edit.addDiary({ text: 'Quiet note', authorId: 'm1', private: true });
    const cn = w.phone.edit.addDiary({ text: 'Note on the quiet matter', authorId: 'm1', caseId: c.id });
    w.phone.store.updateDb((db) => {
      db.fees.push({ caseId: c.id, agreed: 5000, payments: [{ date: '2026-12-01', amount: 1000, mode: 'Cash' }] });
      db.docs.push({ ...structuredClone(db.docs[0]), id: 'quiet-file', caseId: undefined, private: true } as never);
    });
    return { c: c.id, t: t.id, n: n.id, cn: cn.id, d: 'quiet-file' };
  });
  await wait();
  await w.laptop.focus();
  await wait();
  expect(w.laptop.db().cases.find((x) => x.id === ids.c)?.private).toBe(true);
  return { ...w, ids };
}
const share = (d: Device, ids: { c: string; t: string; n: string; d: string }) =>
  d.run(() => {
    d.edit.updateCase(ids.c, { private: false });
    d.edit.updateTask(ids.t, { private: false });
    d.edit.updateDiary(ids.n, { private: false });
    d.edit.updateDocument(ids.d, { private: false });
  });
/** Any edit at all, on something else. */
const tickSomething = (d: Device) => d.run(() => d.store.updateDb((db) => void (db.tasks.find((t) => !t.private)!.done = true)));

describe('sharing a private item while another device of the same person holds the old private copy', () => {
  it('an unrelated edit on the other device does not take it out of the chamber', async () => {
    const { srv, phone, laptop, ids } = await withPrivate();
    share(phone, ids);
    await wait();
    tickSomething(laptop);
    await wait();
    await laptop.focus();
    await phone.focus();
    await wait();
    for (const id of Object.values(ids)) expect(srv.where(id), id).toEqual({ chamber: true, priv: false });
    for (const d of [phone, laptop]) {
      const db = d.db();
      expect(db.cases.find((c) => c.id === ids.c)).toMatchObject({ title: 'Quiet matter' });
      expect(db.cases.find((c) => c.id === ids.c)!.private).toBeUndefined();
      expect(db.tasks.some((t: Task) => t.id === ids.t)).toBe(true);
      expect(db.diary.filter((n: DiaryEntry) => n.id === ids.n || n.id === ids.cn)).toHaveLength(2);
      expect(db.fees.filter((f) => f.caseId === ids.c)).toMatchObject([{ agreed: 5000, payments: [{ amount: 1000 }] }]);
    }
  });

  it('nor does looking at the other device when the private store answers late', async () => {
    const { srv, phone, laptop, ids } = await withPrivate();
    srv.live = false; // the laptop was asleep
    share(phone, ids);
    await wait();
    srv.slowPrivate = 300;
    await laptop.focus();
    await wait();
    await wait();
    for (const id of Object.values(ids)) expect(srv.where(id), id).toEqual({ chamber: true, priv: false });
    expect(laptop.db().cases.filter((c) => c.id === ids.c)).toHaveLength(1);
  });

  it('nor does looking at it between the two saves, when both copies on the server are fresh', async () => {
    const { srv, phone, laptop, ids } = await withPrivate();
    srv.live = false;
    share(phone, ids);
    await wait(760); // the chamber copy is saved, the private one is not yet
    expect(srv.where(ids.c)).toEqual({ chamber: true, priv: true });
    await laptop.focus();
    await wait();
    await laptop.focus();
    await phone.focus();
    await wait();
    for (const id of Object.values(ids)) expect(srv.where(id), id).toEqual({ chamber: true, priv: false });
    expect(laptop.db().cases.filter((c) => c.id === ids.c)).toHaveLength(1);
    expect(phone.db().cases.filter((c) => c.id === ids.c)).toHaveLength(1);
  });

  it('what the other device had changed offline in the private copy goes into the shared one', async () => {
    const { srv, phone, laptop, ids } = await withPrivate();
    laptop.net.offline = true;
    laptop.run(() =>
      laptop.store.updateDb((db) => {
        const c = db.cases.find((x) => x.id === ids.c)!;
        c.stage = 'Evidence';
        c.hearings.push({ date: '2026-12-19', proceedings: 'Recorded on the laptop' });
      }),
    );
    await wait();
    share(phone, ids);
    phone.run(() => phone.edit.updateCase(ids.c, { title: 'No longer quiet' }));
    await wait();
    for (const slow of [0, 300]) {
      srv.slowChamber = slow; // the private store answers first, too
      laptop.net.offline = false;
      await laptop.focus('online');
      await wait(5000);
    }
    const c = (srv.rows.data.data.cases as ReturnType<Device['db']>['cases']).find((x) => x.id === ids.c)!;
    expect(c).toMatchObject({ title: 'No longer quiet', stage: 'Evidence' });
    expect(c.hearings.map((h) => h.proceedings)).toEqual(['Recorded on the laptop']);
    await laptop.focus();
    await wait();
    expect(srv.where(ids.c)).toEqual({ chamber: true, priv: false });
  });

  it('a phone that still runs the older app leaves no stamp: both copies stay until the private store says it is gone', async () => {
    const { srv, laptop, ids } = await withPrivate();
    // What the older app does: the case goes into the chamber copy first, a moment later out of the private one.
    const row = srv.own.get('m1.c1')!;
    const c = structuredClone(row.data.cases.find((x) => x.id === ids.c)!);
    delete c.private;
    srv.rows.data = { data: { ...srv.rows.data.data, cases: [...srv.rows.data.data.cases, c] }, version: srv.rows.data.version + 1 };
    await laptop.focus();
    await wait();
    tickSomething(laptop);
    await wait();
    expect(srv.where(ids.c)).toEqual({ chamber: true, priv: true });
    srv.own.set('m1.c1', { data: { ...row.data, cases: [], fees: [], diary: row.data.diary.filter((n) => n.id !== ids.cn) }, savedAt: 'later' });
    await laptop.focus();
    await wait();
    tickSomething(laptop);
    await wait();
    expect(srv.where(ids.c)).toEqual({ chamber: true, priv: false });
    expect(laptop.db().cases.find((x) => x.id === ids.c)?.private).toBeUndefined();
  });
});

describe('making a shared case private', () => {
  it('stays private when the other device had changed it, and can go back and forth', async () => {
    const { srv, phone, laptop } = await phoneAndLaptop();
    laptop.net.offline = true;
    laptop.run(() => laptop.edit.updateCase('k2', { stage: 'Evidence' }));
    await wait();
    phone.run(() => phone.edit.updateCase('k2', { private: true }));
    await wait();
    laptop.net.offline = false;
    await laptop.focus('online');
    await wait(5000);
    await phone.focus();
    await wait(5000);
    expect(srv.where('k2')).toEqual({ chamber: false, priv: true });
    phone.run(() => phone.edit.updateCase('k2', { private: false }));
    await wait();
    await laptop.focus();
    await wait();
    expect(srv.where('k2')).toEqual({ chamber: true, priv: false });
    laptop.run(() => laptop.edit.updateCase('k2', { private: true }));
    await wait();
    await phone.focus();
    await wait();
    expect(srv.where('k2')).toEqual({ chamber: false, priv: true });
    expect(phone.db().cases.find((c) => c.id === 'k2')?.private).toBe(true);
  });
});

describe('someone who may not write the chamber’s fees', () => {
  it('shares a private case: its fees and expenses stay with them', async () => {
    const srv = chamber();
    const { phone } = await phoneAndLaptop(srv, 'm2');
    const c = phone.run(() => phone.edit.addCase({ title: 'My own matter', caseNo: '', category: 'Civil', courtId: 'lhc', private: true }));
    phone.run(() =>
      phone.store.updateDb((db) => {
        db.fees.push({ caseId: c.id, agreed: 7000, payments: [{ date: '2026-12-01', amount: 2000, mode: 'Cash' }] });
        db.expenses.push({ id: 'mine-e', caseId: c.id, date: '2026-12-01', amount: 300, kind: 'Stamp paper', reimbursed: false });
      }),
    );
    await wait();
    phone.run(() => phone.edit.updateCase(c.id, { private: false }));
    await wait();
    await phone.focus();
    await wait();
    expect(srv.where(c.id, 'm2')).toEqual({ chamber: true, priv: false });
    expect(srv.own.get('m2.c1')!.data.fees).toMatchObject([{ caseId: c.id, agreed: 7000 }]);
    expect(srv.own.get('m2.c1')!.data.expenses).toHaveLength(1);
    expect(phone.db().fees.find((f) => f.caseId === c.id)?.agreed).toBe(7000);

    // The senior keeps a ledger of the chamber's own for that case. When this person becomes a senior, the two are put together.
    srv.rows.billing = { data: { ...srv.rows.billing.data, fees: [...srv.rows.billing.data.fees, { caseId: c.id, agreed: 9000, payments: [{ date: '2026-12-02', amount: 500, mode: 'Cash' }] }] }, version: srv.rows.billing.version + 1 };
    srv.members.m2 = 'senior';
    await phone.focus();
    await wait();
    tickSomething(phone);
    await wait();
    const ledger = (srv.rows.billing.data.fees as { caseId: string; agreed: number; payments: { amount: number }[] }[]).filter((f) => f.caseId === c.id);
    expect(ledger).toMatchObject([{ agreed: 9000 }]);
    expect(ledger[0].payments.map((p) => p.amount)).toEqual([500, 2000]);
  });

  it('a clerk who may not add cases and shares a private one gets it back as private, and is told', async () => {
    const srv = chamber();
    const { phone } = await phoneAndLaptop(srv, 'm3');
    const c = phone.run(() => phone.edit.addCase({ title: 'The clerk’s own', caseNo: '', category: 'Civil', courtId: 'lhc', private: true }));
    const n = phone.run(() => phone.edit.addDiary({ text: 'About it', authorId: 'm3', caseId: c.id }));
    await wait();
    phone.run(() => phone.edit.updateCase(c.id, { private: false }));
    await wait(5000);
    await phone.focus();
    await wait(5000);
    expect(srv.where(c.id, 'm3')).toEqual({ chamber: false, priv: true });
    expect(srv.where(n.id, 'm3')).toEqual({ chamber: false, priv: true });
    expect(phone.db().cases.find((x) => x.id === c.id)?.private).toBe(true);
    expect(phone.run(() => phone.sync.getSyncStatus().cases)).toMatchObject([{ id: c.id, why: 'role' }]);
    expect(phone.run(() => phone.sync.getSyncStatus().status)).toBe('saved');
  });
});
