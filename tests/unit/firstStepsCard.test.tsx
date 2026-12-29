import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Client from '../../src/lib/cloud/client';
import type * as Push from '../../src/lib/push';
import type * as Store from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

const push = vi.hoisted(() => ({ savedPrefs: vi.fn(), currentSubscription: vi.fn() }));
vi.mock('../../src/lib/push', async (orig) => ({ ...(await orig<typeof Push>()), ...push }));
vi.mock('../../src/lib/cloud/client', async (orig) => ({ ...(await orig<typeof Client>()), cloudEnabled: true }));
vi.mock('../../src/lib/store', async (orig) => ({ ...(await orig<typeof Store>()), getMode: () => 'cloud' }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: true, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import { FirstSteps } from '../../src/components/dashboard/FirstSteps';

const LABEL = 'Turn on hearing reminders on your phone';
/** Done steps are plain text; open ones are links. */
const ticked = () => waitFor(() => expect(screen.getByText(LABEL).closest('a')).toBeNull());

beforeEach(() => {
  loadSamplePractice({ empty: true });
  // The browser said yes once; that alone does not mean reminders reach this phone.
  vi.stubGlobal('Notification', { permission: 'granted' });
  push.savedPrefs.mockReset().mockResolvedValue(null);
  push.currentSubscription.mockReset().mockResolvedValue(null);
});
afterEach(() => vi.unstubAllGlobals());

describe('First steps: hearing reminders', () => {
  it('stay open when the browser allows notifications but reminders were switched off here', async () => {
    render(<FirstSteps />);
    await waitFor(() => expect(push.savedPrefs).toHaveBeenCalled());
    expect(await screen.findByRole('link', { name: LABEL })).toBeInTheDocument();
  });

  it('are ticked when the server has this phone', async () => {
    push.savedPrefs.mockResolvedValue({ endpoint: 'x', lang: 'en', evening: 20, morning: 7 });
    render(<FirstSteps />);
    await ticked();
  });

  it('go by the phone itself when the server cannot be asked', async () => {
    push.savedPrefs.mockRejectedValue(new Error('offline'));
    push.currentSubscription.mockResolvedValue({ endpoint: 'x' });
    render(<FirstSteps />);
    await ticked();
  });
});
