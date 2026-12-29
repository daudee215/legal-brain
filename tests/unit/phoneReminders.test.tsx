/** The reminders card: what it says about signing out, and what it does when a test reaches no phone. */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ saved: null as null | { evening: number; morning: number }, down: false, reached: 1 }));
vi.mock('../../src/components/shell/CloudProvider', () => ({ useCloud: () => ({ view: 'on' }) }));
vi.mock('../../src/lib/push', async (real) => ({
  ...(await real<typeof import('../../src/lib/push')>()),
  pushSupport: () => 'ok',
  savedPrefs: async () => {
    if (server.down) throw new Error('Failed to fetch');
    return server.saved;
  },
  sendTestPush: async () => server.reached,
}));

import { PhoneReminders } from '../../src/components/reminders/PhoneReminders';

const sendTest = async (then: () => void) => {
  render(<PhoneReminders />);
  const button = await screen.findByRole('button', { name: 'Send a test' });
  expect(screen.getByText('On for this phone')).toBeInTheDocument();
  then();
  fireEvent.click(button);
  expect(await screen.findByRole('status')).toHaveTextContent('The test did not reach this phone.');
};

describe('the phone reminders card', () => {
  beforeEach(() => Object.assign(server, { saved: { evening: 20, morning: 7 }, down: false, reached: 0 }));

  it('says that signing out turns reminders off on this device', async () => {
    render(<PhoneReminders />);
    expect(await screen.findByText(/Signing out turns reminders off on this device\. Turn them on again after you log in\./)).toBeInTheDocument();
  });

  it('stops saying it is on and offers to turn it on when the server has dropped this phone', async () => {
    await sendTest(() => void (server.saved = null));
    expect(screen.queryByText('On for this phone')).toBeNull();
    expect(screen.getByRole('button', { name: 'Turn on reminders' })).toBeInTheDocument();
  });

  it('leaves it as it was when the phone is still on the list, or the server could not be asked', async () => {
    await sendTest(() => {});
    expect(screen.getByRole('button', { name: 'Turn off' })).toBeInTheDocument();
    server.down = true;
    fireEvent.click(screen.getByRole('button', { name: 'Send a test' }));
    expect(await screen.findByRole('status')).toHaveTextContent('The test did not reach this phone.');
    expect(screen.getByRole('button', { name: 'Turn off' })).toBeInTheDocument();
  });
});
