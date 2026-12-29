/** Signing up with cases already on the device, when the copy into the new chamber stops half way. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Chamber from '../../src/lib/cloud/chamber';
import type * as Client from '../../src/lib/cloud/client';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: push }) }));
vi.mock('../../src/lib/cloud/client', async (orig) => ({ ...(await orig<typeof Client>()), cloudEnabled: true, storedLogin: () => ({ id: 'u1', email: 'sana@example.com' }) }));
vi.mock('../../src/lib/cloud/chamber', async (orig) => ({
  ...(await orig<typeof Chamber>()),
  currentUser: async () => null,
  signUp: async () => {},
  createChamber: async () => 'c1',
  chooseChamber: () => {},
}));

import SignupPage from '../../src/app/signup/page';
import { setBackend, unfinishedCopy, type Backend } from '../../src/lib/cloud/sync';
import { startFresh, updateDb } from '../../src/lib/store';
import { samplePractice as seed } from '../fixtures/samplePractice';

beforeEach(() => {
  push.mockClear();
  window.localStorage.clear();
  startFresh();
  updateDb((db) => void db.cases.push(structuredClone(seed.cases[0])));
  setBackend({ saveDoc: async () => Promise.reject(new TypeError('Failed to fetch')) } as unknown as Backend);
});
afterEach(() => {
  setBackend(null);
  vi.restoreAllMocks();
});

const signUp = () => {
  render(<SignupPage />);
  fireEvent.change(screen.getByLabelText('Your full name'), { target: { value: 'Sana' } });
  fireEvent.change(screen.getByLabelText('Your position'), { target: { value: 'senior' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sana@example.com' } });
  fireEvent.submit(document.querySelector('form')!);
};

describe('sign-up when the copy fails', () => {
  it('goes to the app, which offers the copy again, without flashing a message nobody can read', async () => {
    signUp();
    await waitFor(() => expect(push).toHaveBeenCalledWith('/app/'));
    expect(unfinishedCopy()).toBe('c1'); // what makes the app ask "copy them now?" (CloudGate)
    expect(screen.queryByText(/were not copied/)).toBeNull();
  });

  it('stays and says so when the app could not be told to offer it (storage full)', async () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === 'lb.copying.v1') throw new DOMException('full', 'QuotaExceededError');
      real.call(this, k, v);
    });
    signUp();
    expect(await screen.findByText(/were not copied.*still on this device/)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    // The account exists now, so the way on is the app, not this form again.
    expect(screen.getByRole('link', { name: 'Open the app' })).toHaveAttribute('href', expect.stringMatching(/^\/app\/?$/));
    expect(screen.queryByRole('button', { name: /Create account/ })).toBeNull();
  });
});
