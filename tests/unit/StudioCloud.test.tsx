/** The Studio of a signed-in chamber: reminder emails that may not be working, resetting rights, and Urdu dates. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Chamber from '../../src/lib/cloud/chamber';
import type * as Client from '../../src/lib/cloud/client';
import type * as Safety from '../../src/lib/cloud/safety';
import type * as Sync from '../../src/lib/cloud/sync';

const m = vi.hoisted(() => ({
  /** What the server says to email_ready(); 'missing' is today's server, which has no such function. */
  ready: 'missing' as boolean | 'missing',
  digest: vi.fn<() => Promise<string>>(),
  links: vi.fn<(chamber: string, user: string, end?: boolean) => Promise<number>>(),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/app/settings/', useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({ useRole: () => ({ role: 'senior', plan: 'chamber', cloud: true, member: { id: 'me', name: 'Sana', role: 'senior' } }) }));
vi.mock('../../src/lib/cloud/client', async (orig) => ({
  ...(await orig<typeof Client>()),
  supabase: () => ({ rpc: async () => (m.ready === 'missing' ? { data: null, error: { message: 'Could not find the function', code: 'PGRST202' } } : { data: m.ready, error: null }) }),
}));
vi.mock('../../src/lib/cloud/chamber', async (orig) => ({ ...(await orig<typeof Chamber>()), sendMyDigest: m.digest }));
vi.mock('../../src/lib/cloud/statusLinks', () => ({ memberStatusLinks: m.links }));
vi.mock('../../src/lib/cloud/sync', async (orig) => ({ ...(await orig<typeof Sync>()), getSyncStatus: () => ({ chamberId: 'c1' }) }));
vi.mock('../../src/lib/cloud/safety', async (orig) => ({
  ...(await orig<typeof Safety>()),
  listBackups: async () => [{ id: 'b1', kind: 'data', taken_at: '2026-12-27T05:30:00Z', reason: 'daily', summary: {} }],
  listActivity: async () => [],
}));

import { Studio } from '../../src/app/app/settings/Studio';
import { invoiceIssued, nextInvoiceNumber, setMemberAccess, setRoleAccess, settingsOf } from '../../src/lib/chamberSettings';
import { todayKey } from '../../src/lib/dates';
import { LanguageProvider } from '../../src/lib/i18n';
import { getDb, startFresh, updateDb } from '../../src/lib/store';

const tab = async (name: RegExp, lang: 'en' | 'ur' = 'en') => {
  render(
    <LanguageProvider initialLang={lang}>
      <Studio />
    </LanguageProvider>,
  );
  fireEvent.click(await screen.findByRole('tab', { name }));
};
const box = () => screen.findByRole('checkbox', { name: 'Send morning hearing emails' });
const saved = () => settingsOf(getDb())?.emailReminders === true;

beforeEach(() => {
  window.localStorage.clear();
  startFresh();
  m.ready = 'missing';
  m.digest.mockReset().mockResolvedValue('sent');
  m.links.mockReset().mockResolvedValue(0);
});

describe('morning hearing emails', () => {
  it('cannot be switched on while the server has no way to send email, and phone reminders are pointed to', async () => {
    m.ready = false;
    await tab(/Reminders/);
    expect(await screen.findByText(/Email is not switched on yet, so no morning emails go out/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /phone reminders/i })).toHaveAttribute('href', expect.stringMatching(/^\/app\/account\/?$/));
    expect(await box()).toBeDisabled();
  });

  it("today's server is asked for a test email first; if it cannot send, the box stays off", async () => {
    m.digest.mockResolvedValue('no-key');
    await tab(/Reminders/);
    expect(await screen.findByText(/Do not rely on these emails until one has reached you/)).toBeInTheDocument();
    fireEvent.click(await box());
    expect(await screen.findByText(/Email is not switched on yet, so no morning emails go out/)).toBeInTheDocument();
    expect(await box()).not.toBeChecked();
    expect(saved()).toBe(false);
  });

  it.each([
    ['nothing', /Not switched on. There is no hearing today or tomorrow/],
    ['limit', /3 times a day/],
  ])('stays off when no test email could go out to prove it works (%s)', async (answer, words) => {
    m.digest.mockResolvedValue(answer);
    await tab(/Reminders/);
    fireEvent.click(await box());
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    expect(await box()).not.toBeChecked();
    expect(saved()).toBe(false);
  });

  it('a test email that could not go out is shown as a failure', async () => {
    m.digest.mockResolvedValue('no-key');
    await tab(/Reminders/);
    fireEvent.click(await screen.findByRole('button', { name: /Email me today's hearings now/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Email is not switched on at the server yet/);
  });

  it('is switched on once a test email went out, and can always be switched off', async () => {
    await tab(/Reminders/);
    fireEvent.click(await box());
    await waitFor(() => expect(saved()).toBe(true));
    expect(screen.getByText(/Test email sent to you/)).toBeInTheDocument();
    fireEvent.click(await box());
    await waitFor(() => expect(saved()).toBe(false));
    expect(m.digest).toHaveBeenCalledTimes(1);
  });

  it('a server that says email is ready needs no test, but still asks to check that one arrives', async () => {
    m.ready = true;
    await tab(/Reminders/);
    expect(await screen.findByText(/make sure it reaches you/)).toBeInTheDocument();
    fireEvent.click(await box());
    await waitFor(() => expect(saved()).toBe(true));
    expect(m.digest).not.toHaveBeenCalled();
  });
});

describe('Reset to defaults', () => {
  beforeEach(() => {
    setRoleAccess('clerk', ['cases.edit']);
    setMemberAccess('jun', ['diary.write']);
  });
  const access = () => settingsOf(getDb());

  it('asks first, and leaves one person’s own rights alone', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await tab(/Access rights/);
    fireEvent.click(await screen.findByRole('button', { name: /Reset to defaults/ }));
    expect(ask).toHaveBeenCalledWith(expect.stringMatching(/own rights keep them/));
    expect(access()?.access?.clerk).toEqual(['cases.edit']);

    ask.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: /Reset to defaults/ }));
    await waitFor(() => expect(access()?.access).toBeUndefined());
    expect(access()?.memberAccess).toEqual({ jun: ['diary.write'] });
    expect(await screen.findByText('Access rights set back to the defaults')).toBeInTheDocument();
    ask.mockRestore();
  });
});

describe('restore points', () => {
  it('show their date and time in Urdu in the Urdu app', async () => {
    await tab(/حفاظت/, 'ur');
    expect(await screen.findByText(/27 دسمبر 2026/)).toHaveTextContent(/صبح 10:30/);
  });
});

describe('taking away the right to edit cases', () => {
  const people = [
    { id: 'jun', name: 'Bilal', email: 'b@example.com', role: 'junior' as const },
    { id: 'own', name: 'Hina', email: 'h@example.com', role: 'junior' as const },
    { id: 'clk', name: 'Aslam', email: 'a@example.com', role: 'clerk' as const },
  ];
  beforeEach(() => {
    updateDb((db) => void db.chamber.members.push(...people));
    setMemberAccess('own', ['cases.edit']);
    m.links.mockImplementation(async (_c, id) => (id === 'jun' ? 2 : 5));
  });
  const box = () => screen.findByRole('alertdialog', { name: 'End their client links too?' });

  it('from a role offers to end the client links of the people it applies to', async () => {
    await tab(/Access rights/);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Junior: Legal drafting and paper books' }));
    expect(m.links).not.toHaveBeenCalled(); // another right: nothing to ask
    fireEvent.click(screen.getByRole('checkbox', { name: 'Junior: Add and edit cases' }));
    expect(await box()).toHaveTextContent('Client links made by Bilal that still work: 2');
    expect(screen.queryByText(/made by Hina/)).toBeNull(); // she keeps her own right
    fireEvent.click(screen.getByRole('button', { name: 'End these links' }));
    await waitFor(() => expect(m.links).toHaveBeenCalledWith('c1', 'jun', true));
    expect(await screen.findByText('Client links ended')).toBeInTheDocument();
  });

  it('from one person says so when the links could not be ended', async () => {
    await tab(/Access rights/);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Set rights' }))[1]);
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Hina: Add and edit cases' }));
    expect(await box()).toHaveTextContent('Client links made by Hina that still work: 5');
    m.links.mockRejectedValue(new TypeError('Failed to fetch'));
    fireEvent.click(screen.getByRole('button', { name: 'End these links' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No internet connection/);
  });
});

describe('the next invoice number', () => {
  const year = Number(todayKey().slice(0, 4));
  const field = () => screen.findByLabelText('Next invoice number this year');
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save letterhead' }));

  it('can be set by hand, down as well as up', async () => {
    invoiceIssued(2026, year); // a slip: the year typed as the number
    await tab(/Chamber profile/);
    expect(await field()).toHaveValue('2027');
    fireEvent.change(await field(), { target: { value: '4x1' } });
    save();
    await waitFor(() => expect(nextInvoiceNumber(getDb(), year)).toBe(41));
  });

  it('is left alone when it was not touched, and an invoice was made meanwhile', async () => {
    await tab(/Chamber profile/);
    expect(await field()).toHaveValue('1');
    invoiceIssued(7, year);
    save();
    expect(nextInvoiceNumber(getDb(), year)).toBe(8);
    fireEvent.change(await field(), { target: { value: '' } });
    save();
    expect(nextInvoiceNumber(getDb(), year)).toBe(8);
  });
});

describe('Files and storage', () => {
  it('says how much is used, not how much is left: the limit is not for one chamber', async () => {
    await tab(/Files and storage/);
    expect((await screen.findByText(/shared with your chamber/)).textContent).toMatch(/^[\d.]+ (B|KB|MB) shared with your chamber$/);
    expect(screen.queryByText(/1 GB/)).toBeNull();
  });
});
