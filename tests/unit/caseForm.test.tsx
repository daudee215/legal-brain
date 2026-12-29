import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const who = { role: 'senior' as 'senior' | 'junior', cloud: false };
vi.mock('next/navigation', () => ({ usePathname: () => '/app/case/', useRouter: () => ({ replace: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: who.role, plan: 'chamber', cloud: who.cloud, member: { id: 'm1', name: 'Adv. Test', role: who.role } }),
}));

/** What was put on each fee receipt. */
const receipts = vi.hoisted(() => [] as object[]);
vi.mock('../../src/lib/pdfDocs', async (original) => ({ ...(await original<object>()), feeReceiptPdf: async (r: object) => (receipts.push(r), new Uint8Array()) }));
vi.mock('../../src/lib/files', async (original) => ({ ...(await original<object>()), downloadBlob: () => {} }));

import { CaseDetail } from '../../src/app/app/case/CaseDetail';
import { CaseFormModal } from '../../src/components/cases/CaseForm';
import { HearingEditModal } from '../../src/components/cases/HearingForm';
import { addCase, addClient, addPayment, deletePayment, recordOutcome, updateCase, upsertFee } from '../../src/lib/mutations';
import { setScreenDateLang } from '../../src/lib/dates';
import { LanguageProvider } from '../../src/lib/i18n';
import { getDb, updateDb } from '../../src/lib/store';
import type { Case } from '../../src/types';
import { loadSamplePractice } from '../fixtures/samplePractice';

/** Saturday 26 December 2026, 11:00 in Pakistan. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T06:00:00Z') });
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  who.role = 'senior';
  who.cloud = false;
});
afterEach(() => {
  cleanup();
  setScreenDateLang('en');
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const at = (day: string, time = '09:00') => `${day}T${time}:00+05:00`;
const kase = (over: Partial<Parameters<typeof addCase>[0]> = {}) =>
  addCase({ title: 'X v. Y', caseNo: 'S. 1/2026', category: 'Civil', courtId: 'lhc', nextHearing: at('2026-12-28', '10:30'), ...over });
const caseOf = (id: string) => getDb().cases.find((c) => c.id === id)!;
const force = (id: string, patch: object) => updateDb((db) => void Object.assign(db.cases.find((c) => c.id === id)!, patch));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
function form(initial: Case | undefined, onSaved: (c: Case, reopened?: boolean) => void = () => {}) {
  const db = getDb();
  return render(<CaseFormModal initial={initial} courts={db.courts} clients={db.clients} members={db.chamber.members} onClose={() => {}} onSaved={onSaved} />);
}

describe('Edit case', () => {
  it('saves only what was changed, keeping what someone else changed meanwhile', () => {
    const c = kase();
    const saved = vi.fn();
    const { rerender } = form(c, saved);
    type('Judge / Bench', 'Bench II');
    // While the form is open, the clerk records today's outcome and the page behind reloads with it.
    force(c.id, { nextHearing: at('2027-01-09'), stage: 'Arguments', status: 'adjourned' });
    const db = getDb();
    rerender(<CaseFormModal initial={caseOf(c.id)} courts={db.courts} clients={db.clients} members={db.chamber.members} onClose={() => {}} onSaved={saved} />);
    press('Save changes');
    expect(caseOf(c.id)).toMatchObject({ judge: 'Bench II', nextHearing: at('2027-01-09'), stage: 'Arguments', status: 'adjourned' });
    expect(saved.mock.calls[0][0]).toMatchObject({ judge: 'Bench II', nextHearing: at('2027-01-09') });
  });

  it('adds a new client once, although the case is refused and Save is pressed again', () => {
    const c = kase();
    form(c);
    fireEvent.change(screen.getByLabelText('Client'), { target: { value: '__new' } });
    fireEvent.change(screen.getByPlaceholderText('Client name'), { target: { value: 'Bilal Ahmed' } });
    updateDb((db) => void (db.cases = db.cases.filter((x) => x.id !== c.id))); // deleted by someone else meanwhile
    press('Save changes');
    expect(screen.getByRole('alert')).toHaveTextContent('Case not found');
    press('Save changes');
    expect(getDb().clients.filter((x) => x.name === 'Bilal Ahmed')).toHaveLength(1);
  });

  it('refuses a five-digit year in plain words', () => {
    const c = kase();
    form(c);
    type('Next hearing', '20277-01-05');
    press('Save changes');
    expect(screen.getByRole('alert')).toHaveTextContent('Check the next hearing date');
    expect(caseOf(c.id).nextHearing).toBe(at('2026-12-28', '10:30'));
    expect(screen.getByLabelText<HTMLInputElement>('Next hearing').max).toBe('2100-12-31');
  });

  it('opens on an unreadable date, says so, and puts it right', () => {
    const c = kase();
    force(c.id, { nextHearing: at('20277-01-05') });
    form(caseOf(c.id));
    expect(screen.getByText(/could not be read/)).toBeInTheDocument();
    type('Next hearing', '2027-01-05');
    press('Save changes');
    expect(caseOf(c.id).nextHearing).toBe(at('2027-01-05'));
  });

  it('tells the page when a new date opened a closed case again', () => {
    const c = kase();
    updateCase(c.id, { status: 'decided' });
    const saved = vi.fn();
    form(caseOf(c.id), saved);
    type('Next hearing', '2027-01-05');
    press('Save changes');
    expect(caseOf(c.id).status).toBe('adjourned');
    expect(saved.mock.calls[0][1]).toBe(true);
  });

  it('refuses a year typed with two digits, when adding and when editing', () => {
    form(undefined);
    type('Case title', 'Old suit');
    type('Court', 'lhc');
    type('Next hearing', '0026-12-30');
    press('Save case');
    expect(screen.getByRole('alert')).toHaveTextContent('Check the next hearing date');
    expect(getDb().cases).toEqual([]);
    cleanup();
    const c = kase();
    form(c);
    type('Next hearing', '0026-12-30');
    press('Save changes');
    expect(screen.getByRole('alert')).toHaveTextContent('Check the next hearing date');
    expect(caseOf(c.id).nextHearing).toBe(at('2026-12-28', '10:30'));
  });

  it('points out a next hearing already past or many years away', () => {
    form(kase());
    expect(screen.queryByText(/already passed|years away/)).toBeNull();
    type('Next hearing', '2026-01-05');
    expect(screen.getByText(/already passed/)).toBeInTheDocument();
    type('Next hearing', '2062-01-05');
    expect(screen.getByText(/years away/)).toBeInTheDocument();
    type('Next hearing', '2027-01-05');
    expect(screen.queryByText(/already passed|years away/)).toBeNull();
  });

  it('shows the newer value when someone else changed the same thing, and saves on a second press', () => {
    const c = kase();
    const saved = vi.fn();
    form(c, saved);
    type('Next hearing', '2027-02-01');
    type('Judge / Bench', 'Bench II');
    force(c.id, { nextHearing: at('2027-01-05'), stage: 'Arguments' });
    press('Save changes');
    expect(screen.getByRole('alert')).toHaveTextContent('Next hearing: 5 Jan 2027, 09:00 AM');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Arguments');
    expect(saved).not.toHaveBeenCalled();
    expect(caseOf(c.id).nextHearing).toBe(at('2027-01-05'));
    press('Save changes');
    expect(caseOf(c.id)).toMatchObject({ nextHearing: at('2027-02-01', '10:30'), judge: 'Bench II', stage: 'Arguments' });
  });

  it('opens a case closed by mistake again, and corrects a result', () => {
    const c = kase();
    updateCase(c.id, { status: 'decided', result: 'Decred' });
    form(caseOf(c.id));
    type('Result', 'Decreed');
    press('Save changes');
    expect(caseOf(c.id)).toMatchObject({ status: 'decided', result: 'Decreed' });
    cleanup();
    const saved = vi.fn();
    form(caseOf(c.id), saved);
    type('Status', 'pending');
    expect(screen.queryByLabelText('Result')).toBeNull();
    press('Save changes');
    expect(caseOf(c.id).status).toBe('pending');
    expect(saved.mock.calls[0][1]).toBe(true);
  });

  it('says that closing a case removes its next hearing', () => {
    const c = kase();
    form(c);
    type('Status', 'disposed');
    expect(screen.getByText(/removes the next hearing on 28 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByLabelText('Next hearing')).toBeDisabled();
    press('Save changes');
    expect(caseOf(c.id).status).toBe('disposed');
    expect(caseOf(c.id).nextHearing).toBeUndefined();
  });

  it('asks before taking a shared case away from everyone else', () => {
    who.cloud = true;
    const c = kase();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const saved = vi.fn();
    form(c, saved);
    fireEvent.click(screen.getByRole('switch', { name: 'Share with chamber' }));
    press('Save changes');
    expect(ask.mock.calls[0][0]).toMatch(/Everyone else will stop seeing it/);
    expect(saved).not.toHaveBeenCalled();
    expect(caseOf(c.id).private).toBeUndefined();
    ask.mockReturnValue(true);
    press('Save changes');
    expect(caseOf(c.id).private).toBe(true);
    cleanup();
    ask.mockClear();
    form(caseOf(c.id));
    fireEvent.click(screen.getByRole('switch', { name: 'Share with chamber' }));
    press('Save changes');
    expect(ask).not.toHaveBeenCalled();
    expect(caseOf(c.id).private).toBeUndefined();
  });

  it('tells someone who is not the senior that their fees stay private when they share a private case', () => {
    who.cloud = true;
    who.role = 'junior';
    const text = /Your fees and expenses for this case stay private to you/;
    const c = kase({ private: true });
    form(caseOf(c.id));
    fireEvent.click(screen.getByRole('switch', { name: 'Share with chamber' }));
    expect(screen.queryByText(text)).toBeNull(); // nothing was entered
    cleanup();
    upsertFee(c.id, 50000);
    form(caseOf(c.id));
    expect(screen.queryByText(text)).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Share with chamber' }));
    expect(screen.getByText(text)).toBeInTheDocument();
    cleanup();
    who.role = 'senior';
    form(caseOf(c.id));
    fireEvent.click(screen.getByRole('switch', { name: 'Share with chamber' }));
    expect(screen.queryByText(text)).toBeNull();
  });

  it('shows a file number used twice to the senior, and offers the next free one', () => {
    const a = kase();
    const b = kase({ title: 'P v. Q' });
    force(b.id, { fileNo: caseOf(a.id).fileNo });
    form(caseOf(b.id));
    expect(screen.getByText(/also the number of “X v\. Y”/)).toBeInTheDocument();
    press('Use 2026/002');
    press('Save changes');
    expect(caseOf(b.id).fileNo).toBe('2026/002');
  });
});

describe('Add a case', () => {
  it('does not pick a court by itself', () => {
    form(undefined);
    expect(screen.getByLabelText('Court')).toHaveValue('');
    type('Case title', 'Old suit');
    press('Save case');
    expect(screen.getByRole('alert')).toHaveTextContent('Pick the court.');
    expect(getDb().cases).toEqual([]);
    type('Court', 'cjl');
    press('Save case');
    expect(getDb().cases[0].courtId).toBe('cjl');
  });

  it('offers the filing date, and leaves it unknown when blank', () => {
    form(undefined);
    type('Case title', 'Old suit');
    type('Court', 'lhc');
    type('Filed on', '2015-03-01');
    press('Save case');
    expect(getDb().cases[0]).toMatchObject({ filedOn: '2015-03-01', fileNo: '2015/001' });
    cleanup();
    form(undefined);
    type('Case title', 'Another');
    type('Court', 'lhc');
    press('Save case');
    expect(getDb().cases[1].filedOnUnknown).toBe(true);
  });
});

describe('Correct hearing', () => {
  it('says what deleting does, and what the case now has', () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-25'), authorId: 'm1' });
    const done = vi.fn();
    render(<HearingEditModal caseId={c.id} index={0} hearing={caseOf(c.id).hearings[0]} onClose={() => {}} onDone={done} />);
    press('Delete hearing');
    expect(screen.getByText(/goes back to the date and status it had before/)).toBeInTheDocument();
    press('Delete');
    expect(done.mock.calls[0][0]).toMatch(/^Hearing deleted.*28 Dec 2026/);
    expect(caseOf(c.id).nextHearing).toBe(at('2026-12-28', '10:30'));
  });

  it('says in the app’s language what is wrong with a date', () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-26'), proceedings: 'Adjourned', nextDate: at('2027-01-25'), authorId: 'm1' });
    render(
      <LanguageProvider initialLang="ur">
        <HearingEditModal caseId={c.id} index={0} hearing={caseOf(c.id).hearings[0]} onClose={() => {}} onDone={() => {}} />
      </LanguageProvider>,
    );
    const wrong = (label: string, value: string, back: string) => {
      type(label, value);
      press('تبدیلیاں محفوظ کریں');
      const said = screen.getByRole('alert').textContent!;
      type(label, back);
      return said;
    };
    expect(wrong('پیشی کی تاریخ', '2027-01-20', '2026-12-26')).toMatch(/^پیشی کی تاریخ چنیں/);
    expect(wrong('اگلی تاریخ', '0027-01-25', '2027-01-25')).toMatch(/سال چار ہندسوں/);
    expect(wrong('اگلی تاریخ', '2026-12-01', '2027-01-25')).toMatch(/سے پہلے کی ہے/);
    expect(caseOf(c.id).hearings[0]).toMatchObject({ date: at('2026-12-26'), nextDate: at('2027-01-25') });
  });

  it('warns that an older entry leaves the next date as it is', () => {
    const c = kase();
    render(<HearingEditModal caseId={c.id} index={0} hearing={{ date: at('2026-12-01'), proceedings: 'x', nextDate: at('2026-12-28') }} onClose={() => {}} onDone={() => {}} />);
    press('Delete hearing');
    expect(screen.getByText(/keeps its next date/)).toBeInTheDocument();
  });
});

describe('The case page', () => {
  it('opens with an unreadable next hearing, and says how to put it right', async () => {
    const c = kase();
    force(c.id, { nextHearing: at('20277-01-05') });
    render(<CaseDetail id={c.id} />);
    expect(await screen.findByText(/This date cannot be read/)).toBeInTheDocument();
  });

  it('does not count days from a filing date nobody gave', async () => {
    const c = kase();
    render(<CaseDetail id={c.id} />);
    expect((await screen.findAllByText('Filing date not set')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/days since filing/)).toBeNull();
    cleanup();
    updateCase(c.id, { filedOn: '2026-12-16' });
    render(<CaseDetail id={c.id} />);
    expect(await screen.findByText('10 days since filing')).toBeInTheDocument();
  });

  it('opens a closed case again from its page', async () => {
    const c = kase();
    updateCase(c.id, { status: 'disposed', result: 'Dismissed in default' });
    render(<CaseDetail id={c.id} />);
    expect(await screen.findByText('Dismissed in default')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record outcome' })).toBeNull();
    press('Re-open case');
    expect(screen.getByLabelText('Status')).toHaveValue('pending');
    type('Next hearing', '2027-01-05');
    press('Save changes');
    expect(await screen.findByRole('button', { name: 'Record outcome' })).toBeInTheDocument();
    expect(caseOf(c.id)).toMatchObject({ status: 'pending', nextHearing: at('2027-01-05') });
    expect(screen.queryByText('Dismissed in default')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Re-open case' })).toBeNull();
  });

  it('shows no percentage while the agreed fee is not set', async () => {
    const c = kase();
    addPayment(c.id, { date: '2026-12-26', amount: 25000, mode: 'Cash' });
    render(<CaseDetail id={c.id} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Fees' }));
    expect(screen.getByText('Agreed fee not set')).toBeInTheDocument();
    expect(screen.queryByText(/%$/)).toBeNull();
    cleanup();
    upsertFee(c.id, 100000);
    render(<CaseDetail id={c.id} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Fees' }));
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  it('names the browser tab after the case', async () => {
    const c = kase();
    const { unmount } = render(<CaseDetail id={c.id} />);
    await screen.findAllByText('X v. Y');
    expect(document.title).toContain('X v. Y');
    unmount();
    expect(document.title).not.toContain('X v. Y');
  });

  it('points out two entries for one day, and corrects the one that was pressed although the list moved', async () => {
    const c = kase();
    recordOutcome(c.id, { date: at('2026-12-20'), proceedings: 'Adjourned by the senior.', authorId: 'm1' });
    render(<CaseDetail id={c.id} />);
    fireEvent.click(await screen.findByRole('tab', { name: /^Hearings/ }));
    expect(screen.queryByText('More than one entry for this day')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Correct hearing of 20 Dec 2026' }));
    act(() => void updateDb((db) => void db.cases.find((x) => x.id === c.id)!.hearings.unshift({ date: at('2026-12-20'), proceedings: 'Adjourned by the clerk.' })));
    expect(await screen.findAllByText('More than one entry for this day')).toHaveLength(2);
    fireEvent.change(screen.getByDisplayValue('Adjourned by the senior.'), { target: { value: 'Corrected.' } });
    press('Save changes');
    expect(caseOf(c.id).hearings.map((h) => h.proceedings)).toEqual(['Adjourned by the clerk.', 'Corrected.']);
  });

  it('"Mark received" settles the promise that was pressed, and the receipt keeps its number', async () => {
    const c = kase();
    updateDb((db) => void db.fees.push({ caseId: c.id, agreed: 0, payments: [], promises: [{ id: 'p1', amount: 5000, dueOn: '2027-01-05', madeOn: '2026-12-10' }, { id: 'p2', amount: 5000, dueOn: '2027-01-20', madeOn: '2026-12-10' }] }));
    const ledger = () => getDb().fees.find((f) => f.caseId === c.id)!;
    render(<CaseDetail id={c.id} />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Fees' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark received' })[1]);
    fireEvent.submit(screen.getByDisplayValue('5000').closest('form')!);
    expect(ledger().promises!.map((p) => p.keptOn)).toEqual([undefined, '2026-12-26']);
    act(() => {
      addPayment(c.id, { date: '2026-12-26', amount: 700, mode: 'Cash' });
      deletePayment(c.id, 0);
    });
    await vi.waitFor(() => expect(screen.getAllByRole('button', { name: 'Receipt' })).toHaveLength(1));
    press('Receipt');
    await vi.waitFor(() => expect(receipts).toHaveLength(1));
    expect(receipts[0]).toMatchObject({ amount: 700, receiptNo: expect.stringMatching(/-002$/) });
  });

  it('keeps a phone number in its own order beside Urdu', async () => {
    const cl = addClient({ name: 'Ali Raza', phone: '0300 1234567' });
    const c = kase({ clientId: cl.id });
    render(<CaseDetail id={c.id} />);
    const n = await screen.findByText('0300 1234567');
    expect(n.tagName).toBe('BDI');
    expect(n).toHaveAttribute('dir', 'ltr');
  });
});
