/** Signing out from the join and sign-up pages and from Settings, and what those screens say about the person's own work. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Chamber from '../../src/lib/cloud/chamber';
import type * as Client from '../../src/lib/cloud/client';
import type * as Sync from '../../src/lib/cloud/sync';

const m = vi.hoisted(() => ({
  user: { email: 'sana@example.com', name: 'Sana' } as { email: string; name: string } | null,
  chambers: [] as { id: string; name: string; role: string }[],
  unsent: false,
  moved: null as object | null,
  signOut: vi.fn(async () => {}),
  sync: { status: 'offline', atRisk: false } as Record<string, unknown>,
  leave: vi.fn(async () => {}),
  onError: undefined as ((text: string) => void) | undefined,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }) }));
vi.mock('../../src/lib/cloud/client', async (orig) => ({ ...(await orig<typeof Client>()), cloudEnabled: true }));
vi.mock('../../src/lib/cloud/chamber', async (orig) => ({
  ...(await orig<typeof Chamber>()),
  currentUser: async () => m.user,
  myChambers: async () => m.chambers,
  peekInvite: async () => ({ chamber_name: 'Khan Law', role: 'junior', used: false, expired: false }),
  signOut: m.signOut,
}));
vi.mock('../../src/lib/cloud/sync', async (orig) => ({ ...(await orig<typeof Sync>()), hasUnsyncedChanges: () => m.unsent, movedCopy: () => m.moved }));
vi.mock('../../src/components/shell/CloudProvider', () => ({
  useCloud: () => ({ sync: m.sync, email: 'sana@example.com' }),
  useSignOut: (onError: (text: string) => void) => {
    m.onError = onError;
    return m.leave;
  },
}));

import { CloudSyncCard } from '../../src/app/app/settings/CloudCards';
import JoinPage from '../../src/app/join/page';
import SignupPage from '../../src/app/signup/page';
import { startFresh } from '../../src/lib/store';

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/join/?code=abc');
  startFresh();
  m.user = { email: 'sana@example.com', name: 'Sana' };
  m.chambers = [];
  m.unsent = false;
  m.moved = null;
  m.signOut.mockClear();
  m.leave.mockClear();
  m.sync = { status: 'offline', atRisk: false };
});

describe('signing out before joining or signing up', () => {
  it.each([
    ['join', () => <JoinPage />, 'Not you?'],
    ['sign-up', () => <SignupPage />, 'Sign out'],
  ])('asks first on the %s page when something was not sent, in both languages', async (_page, page, button) => {
    m.unsent = true;
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(page());
    fireEvent.click(await screen.findByRole('button', { name: button }));
    expect(ask).toHaveBeenCalledWith(expect.stringMatching(/not reached the server yet[\s\S]*سرور تک نہیں پہنچیں/));
    expect(m.signOut).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: button }));
    await waitFor(() => expect(m.signOut).toHaveBeenCalledTimes(1));
    ask.mockRestore();
  });
});

describe('the join page', () => {
  it('says that the person’s own chamber stays, only when they have one', async () => {
    const { unmount } = render(<JoinPage />);
    await screen.findByText('sana@example.com');
    expect(screen.queryByText(/Your own chamber stays/)).toBeNull();
    unmount();
    m.chambers = [{ id: 'c1', name: 'Mine', role: 'senior' }];
    render(<JoinPage />);
    expect(await screen.findByText(/Your own chamber stays. Use Switch chamber/)).toBeInTheDocument();
    expect(screen.getByText(/آپ کا اپنا چیمبر موجود رہے گا/)).toHaveAttribute('lang', 'ur');
  });
});

describe('the box that brings this device’s cases into a new account', () => {
  it.each([
    ['ticked for a practice that was never moved', null, true],
    ['not ticked when it was already moved into an account', { savedAt: 'x', files: true }, false],
  ])('is %s', async (_what, moved, ticked) => {
    m.user = null;
    m.moved = moved;
    render(<SignupPage />);
    const box = await screen.findByRole('checkbox', { name: /Bring this device/ });
    await waitFor(() => expect((box as HTMLInputElement).checked).toBe(ticked));
    expect(screen.getByText(/stays until you remove it, and opens without logging in/)).toBeInTheDocument();
  });
});

describe('the sync card in Settings', () => {
  const card = () => render(<CloudSyncCard chamber="Khan Law" cases={2} clients={1} storageBytes={2048} />);

  it('signs out the same way as everywhere else, and shows why when that failed', async () => {
    card();
    fireEvent.click(screen.getByRole('button', { name: /Sign out/ }));
    expect(m.leave).toHaveBeenCalledTimes(1);
    m.onError?.('No internet connection.');
    expect(await screen.findByRole('alert')).toHaveTextContent('No internet connection.');
  });

  it('shows the space used and no limit, and never says "kept on this device" when the device is full', () => {
    const { unmount } = card();
    expect(screen.getByTestId('storage-used').textContent).not.toMatch(/of 1/);
    const kept = screen.getByText(/kept on this device/i).textContent;
    unmount();
    m.sync = { status: 'offline', atRisk: true };
    card();
    expect(screen.queryByText(kept!)).toBeNull();
    expect(screen.getByText(/This device is full/)).toBeInTheDocument();
  });
});
