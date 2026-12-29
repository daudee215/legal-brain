import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/components/shell/RoleProvider', () => ({ useRole: () => ({ role: 'senior', cloud: false, member: { id: 'me', name: 'Arooj', role: 'senior' } }) }));

import ClientsPage from '../../src/app/app/clients/page';
import InsightsPage from '../../src/app/app/insights/page';
import { ConflictCheck } from '../../src/components/clients/ConflictCheck';
import { ExpensesPanel } from '../../src/components/fees/ExpensesPanel';
import { PaymentEditModal } from '../../src/components/fees/PaymentEdit';
import { PaymentForm } from '../../src/components/fees/PaymentForm';
import { PromisedPayments } from '../../src/components/fees/PromisedPayments';
import { PromisesDueCard } from '../../src/components/fees/PromisesDueCard';
import { ClientReminders } from '../../src/components/reminders/ClientReminders';
import { LanguageProvider } from '../../src/lib/i18n';
import { addCase, addClient, addExpense, addPayment, recordOutcome, updateClient, upsertFee } from '../../src/lib/mutations';
import { addFeePromise, promisesDue } from '../../src/lib/promisesStore';
import { remindersFor } from '../../src/lib/reminders';
import { hearingsOn } from '../../src/lib/repo';
import { getDb, updateDb } from '../../src/lib/store';
import { useData } from '../../src/lib/useData';
import { loadSamplePractice } from '../fixtures/samplePractice';

const at = (day: string) => `${day}T09:00:00+05:00`;
const ledger = () => getDb().fees[0];

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T06:00:00Z') });
  localStorage.clear();
  loadSamplePractice({ empty: true });
});
afterEach(() => void vi.useRealTimers());

function kase(name: string, phone: string, nextHearing?: string) {
  const clientId = addClient({ name, phone, city: 'Lahore', cnicMasked: '35202-*****-1' }).id;
  return addCase({ title: `${name} v. State`, caseNo: `${name} 1/2026`, category: 'Civil', courtId: 'lhc', clientId, nextHearing, filedOn: '2026-01-05' });
}
const urdu = (ui: React.ReactNode) => {
  localStorage.setItem('lb.lang', 'ur');
  return render(<LanguageProvider initialLang="ur">{ui}</LanguageProvider>);
};

describe('Send next', () => {
  function Card() {
    const rows = useData(async () => remindersFor('2026-12-29', await hearingsOn('2026-12-29'), getDb().clients));
    return rows ? <ClientReminders dayKey="2026-12-29" rows={rows} canSend /> : null;
  }

  it('opens the chat of the client it marks as reminded', async () => {
    kase('Aslam', '0300-1111111', at('2026-12-29'));
    kase('Bilal', '0300-2222222', at('2026-12-29'));
    kase('Chand', '0300-3333333', at('2026-12-29'));
    render(<Card />);
    await screen.findByRole('link', { name: 'Send next' });
    const opened: string[] = [];
    for (let i = 0; i < 3; i++) {
      const link = screen.getByRole('link', { name: 'Send next' });
      fireEvent.click(link);
      // A browser follows the link only after React has shown the next client, so read the address then.
      await act(async () => {});
      opened.push(/me\/(\d+)/.exec(link.getAttribute('href')!)![1]);
    }
    expect(opened).toEqual(['923001111111', '923002222222', '923003333333']);
    expect(getDb().cases.every((c) => c.remindedFor === '2026-12-29')).toBe(true);
  });
});

describe('promised payments after a part payment', () => {
  const promised = (msgLang?: 'en' | 'ur') => {
    const c = kase('Aslam', '0300-1111111');
    if (msgLang) updateClient(c.clientId, { msgLang });
    addFeePromise(c.id, { amount: 50000, dueOn: '2026-12-28' });
    addPayment(c.id, { date: '2026-12-28', amount: 45000, mode: 'Cash' });
    return c;
  };
  const text = (link: HTMLElement) => decodeURIComponent(link.getAttribute('href')!.split('text=')[1]);

  it('the Today card shows and asks for what is left', async () => {
    promised();
    render(<PromisesDueCard />);
    const link = await screen.findByRole('link', { name: 'Remind on WhatsApp' });
    expect(screen.getByText('Rs 5,000 left of Rs 50,000')).toBeInTheDocument();
    expect(text(link)).toContain('Rs 5,000 is left');
  });

  it('the Fees tab says the same, and "Mark received" fills in what is left', () => {
    const c = promised();
    const onMarkReceived = vi.fn();
    render(<PromisedPayments caseId={c.id} promises={ledger().promises} client={getDb().clients[0]} caseTitle={c.title} onMarkReceived={onMarkReceived} notify={() => {}} />);
    expect(screen.getByText('Rs 5,000 left of Rs 50,000')).toBeInTheDocument();
    expect(text(screen.getByRole('link', { name: 'Remind on WhatsApp' }))).toContain('Rs 5,000 is left');
    fireEvent.click(screen.getByRole('button', { name: 'Mark received' }));
    expect(onMarkReceived.mock.calls[0][0]).toMatchObject({ id: ledger().promises![0].id, amount: 5000 });
  });

  it('asks for the whole amount of a promise saved by an older version right after a payment that day', async () => {
    const c = kase('Aslam', '0300-1111111');
    addPayment(c.id, { date: '2026-12-20', amount: 25000, mode: 'Cash' });
    updateDb((db) => void (db.fees[0].promises = [{ id: 'old', amount: 25000, dueOn: '2026-12-27', madeOn: '2026-12-20' }]));
    const { unmount } = render(<PromisesDueCard />);
    expect(text(await screen.findByRole('link', { name: 'Remind on WhatsApp' }))).not.toContain('left');
    expect(screen.getByText('Rs 25,000')).toBeInTheDocument();
    unmount();
    render(<PromisedPayments caseId={c.id} promises={ledger().promises} client={getDb().clients[0]} caseTitle={c.title} onMarkReceived={() => {}} notify={() => {}} />);
    expect(screen.getByText('Rs 25,000')).toBeInTheDocument();
    expect(text(screen.getByRole('link', { name: 'Remind on WhatsApp' }))).not.toContain('left');
  });

  it('the Fees tab shows a promise as kept, as the Today card does, when its payment came from another device', async () => {
    const c = kase('Aslam', '0300-1111111');
    addFeePromise(c.id, { amount: 50000, dueOn: '2026-12-28' });
    updateDb((db) => void db.fees[0].payments.push({ date: '2026-12-28', amount: 50000, mode: 'Cash' })); // as a sync adds it
    expect(promisesDue()).toEqual([]);
    render(<PromisedPayments caseId={c.id} promises={ledger().promises} client={getDb().clients[0]} caseTitle={c.title} onMarkReceived={() => {}} notify={() => {}} />);
    expect(screen.getByText('Kept')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Remind on WhatsApp' })).toBeNull();
  });

  it('the reminder is in the language set for the client', async () => {
    const c = promised('ur');
    const { unmount } = render(<PromisesDueCard />);
    expect(text(await screen.findByRole('link', { name: 'Remind on WhatsApp' }))).not.toMatch(/Assalam|reminder|Dec/);
    unmount();
    updateClient(c.clientId, { msgLang: 'en' });
    render(<PromisedPayments caseId={c.id} promises={ledger().promises} client={getDb().clients[0]} caseTitle={c.title} onMarkReceived={() => {}} notify={() => {}} />);
    expect(text(screen.getByRole('link', { name: 'Remind on WhatsApp' }))).not.toMatch(/[؀-ۿ]/);
  });
});

describe('fees in Urdu', () => {
  /** English words left on screen; Rs, dates' figures and the names people typed do not count. */
  const english = (el: HTMLElement) => (el.textContent ?? '').replace(/Rs|Aslam|State|v\./g, '').match(/[A-Za-z]{2,}/g);

  it('the payment form is in Urdu and still saves the mode as before', () => {
    const c = kase('Aslam', '0300-1111111');
    const done = vi.fn();
    const { container } = urdu(<PaymentForm caseId={c.id} onDone={done} />);
    expect(english(container)).toBeNull();
    expect(container.innerHTML).not.toMatch(/placeholder="[^"]*[A-Za-z]{2}/);
    fireEvent.submit(container.querySelector('form')!);
    expect(english(container)).toBeNull(); // the error too
    fireEvent.change(screen.getByLabelText('وصول شدہ رقم (روپے)'), { target: { value: '0' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(screen.getByText('رقم صفر سے زیادہ ہونی چاہیے')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('وصول شدہ رقم (روپے)'), { target: { value: '25,000' } });
    fireEvent.change(container.querySelector('select')!, { target: { value: 'Bank transfer' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(ledger().payments).toEqual([expect.objectContaining({ amount: 25000, mode: 'Bank transfer' })]);
    expect(done.mock.calls[0][0]).not.toMatch(/recorded/);
  });

  it('a payment without a real date saves nothing at all, not even the agreed fee typed with it', () => {
    const c = kase('Aslam', '0300-1111111');
    const { container } = urdu(<PaymentForm caseId={c.id} onDone={() => {}} />);
    fireEvent.change(container.querySelector('input:not([type=date])')!, { target: { value: '100000' } });
    fireEvent.change(screen.getByLabelText('وصول شدہ رقم (روپے)'), { target: { value: '25000' } });
    const day = container.querySelector<HTMLInputElement>('input[type=date]')!;
    expect(day.required).toBe(true);
    for (const value of ['', '0026-12-28']) {
      fireEvent.change(day, { target: { value } });
      fireEvent.submit(container.querySelector('form')!);
      expect(screen.getByText('ادائیگی کی تاریخ درج کریں')).toBeInTheDocument();
      expect(getDb().fees).toEqual([]);
    }
    fireEvent.change(day, { target: { value: '2026-12-28' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(ledger()).toMatchObject({ agreed: 100000, payments: [{ amount: 25000, date: '2026-12-28' }] });
  });

  it('the edit payment window offers the modes in Urdu', () => {
    const c = kase('Aslam', '0300-1111111');
    addPayment(c.id, { date: '2026-12-28', amount: 1000, mode: 'Cheque' });
    const { container } = urdu(<PaymentEditModal caseId={c.id} index={0} payment={ledger().payments[0]} onClose={() => {}} onDone={() => {}} />);
    expect(english(container.querySelector('select')!)).toBeNull();
    expect(container.querySelector('select')!.value).toBe('Cheque');
  });

  it('expenses are in Urdu, with the kind saved as before', async () => {
    const c = kase('Aslam', '0300-1111111');
    const { container } = urdu(<ExpensesPanel caseId={c.id} />);
    await screen.findByText('ابھی کوئی خرچہ درج نہیں');
    fireEvent.click(screen.getByRole('button', { name: 'خرچہ درج کریں' }));
    fireEvent.change(container.querySelector('select')!, { target: { value: 'Stamp paper' } });
    fireEvent.change(container.querySelector('input[type=number]')!, { target: { value: '500' } });
    expect(english(container)).toBeNull();
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(container.querySelector('li')).not.toBeNull());
    expect(getDb().expenses[0]).toMatchObject({ kind: 'Stamp paper', amount: 500 });
    expect(english(container)).toBeNull();
    fireEvent.click(container.querySelector('li button')!);
    expect(english(container)).toBeNull();
  });

  it('an expense shows both states', async () => {
    const c = kase('Aslam', '0300-1111111');
    addExpense({ caseId: c.id, date: '2026-12-01', amount: 700, kind: 'Travel', reimbursed: true });
    render(<ExpensesPanel caseId={c.id} />);
    expect(await screen.findByRole('button', { name: /Reimbursed/ })).toHaveAttribute('title', 'Mark as not reimbursed');
  });
});

describe('phone and identity card numbers in Urdu', () => {
  it('keep their left-to-right order on the Clients page and in the conflict check', async () => {
    addClient({ name: 'Aslam', phone: '+92 300 1234567', cnicMasked: '35202-*****-1' });
    const { container } = urdu(<><ClientsPage /></>);
    await waitFor(() => expect([...container.querySelectorAll('bdi[dir=ltr]')].map((x) => x.textContent)).toEqual(['+92 300 1234567', '35202-*****-1']));
    const again = urdu(<ConflictCheck />);
    fireEvent.change(again.container.querySelector('input')!, { target: { value: 'Aslam' } });
    await waitFor(() => expect(again.container.querySelector('bdi[dir=ltr]')?.textContent).toBe('+92 300 1234567'));
  });
});

describe('Conflict check', () => {
  it('does not call a party the respondent when the title does not show the sides', async () => {
    kase('Someone Else', '0300-1111111');
    updateDb((db) => void (db.cases[0].title = 'In re: Estate of Haji Rahim'));
    render(<ConflictCheck />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Rahim' } });
    expect(await screen.findByText('Side not clear from the title')).toBeInTheDocument();
    expect(screen.queryByText(/respondent/i)).toBeNull();
  });
});

describe('Practice insights figures', () => {
  it('counts a hearing held today, and shows the true average wait and balance', async () => {
    const a = kase('Aslam', '0300-1111111');
    upsertFee(a.id, 200000);
    addPayment(a.id, { date: '2026-12-01', amount: 51000, mode: 'Cash' });
    const b = addCase({ title: 'Second', caseNo: '2/2026', category: 'Civil', courtId: 'lhc', clientId: a.clientId, filedOn: '2026-01-05' });
    addPayment(b.id, { date: '2026-12-01', amount: 100000, mode: 'Cash' });
    recordOutcome(a.id, { date: at('2026-12-18'), proceedings: 'Adjourned', nextDate: at('2026-12-28'), authorId: 'me' });
    recordOutcome(a.id, { date: at('2026-12-28'), proceedings: 'Arguments heard', nextDate: at('2027-01-08'), authorId: 'me' });
    render(<InsightsPage />);
    expect((await screen.findByText('Hearings, last 90 days')).closest('.card-fx')).toHaveTextContent(/2$/);
    expect(screen.getByText('Average wait').closest('.card-fx')).toHaveTextContent(/10 days$/);
    expect(screen.getByText('149,000')).toBeInTheDocument();
  });
});
