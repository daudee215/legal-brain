/** The operator page with today's server, and with one that also counts every stored file and reports on the phone reminders. */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Admin from '../../src/lib/cloud/admin';

const srv = vi.hoisted(() => ({ extra: {} as Record<string, unknown> }));
vi.mock('../../src/components/shell/CloudProvider', () => ({ useCloud: () => ({ view: 'on' }) }));
vi.mock('../../src/components/assistant/AdminAiCard', () => ({ AdminAiCard: () => null }));
vi.mock('../../src/components/library/AdminLibraryCard', () => ({ AdminLibraryCard: () => null }));
vi.mock('../../src/components/admin/AdminFeedbackCard', () => ({ AdminFeedbackCard: () => null }));
vi.mock('../../src/components/admin/AdminPaymentsCard', () => ({ AdminPaymentsCard: () => null }));
vi.mock('../../src/lib/cloud/admin', async (orig) => ({
  ...(await orig<typeof Admin>()),
  amIAdmin: async () => true,
  adminErrors: async () => [],
  adminOverview: async () => ({
    generatedAt: '2026-12-29T12:00:00Z', users: 2, usersNew7d: 1, usersActive7d: 2, chamberPlans: { solo: 1 }, signupsByWeek: [], errors24h: 0,
    chambers: [{ id: 'c1', name: 'Khan Law', plan: 'solo', createdAt: '2026-12-01T00:00:00Z', seats: 1, members: 1, seniors: [], cases: 1, clients: 1, hearings: 1, dataBytes: 2048, lastSaved: null, files: 1, fileBytes: 100 * 1024 * 1024, lastSignIn: null }],
    ...srv.extra,
  }),
}));

import AdminPage from '../../src/app/app/admin/page';

beforeEach(() => void (srv.extra = {}));
const open = async (extra: Record<string, unknown> = {}) => {
  srv.extra = extra;
  render(<AdminPage />);
  await screen.findByText('Documents (file storage)');
};

describe('the operator page', () => {
  it("adds up the chambers' files on today's server, and says nothing about reminders", async () => {
    await open();
    expect(screen.getByText(/100.0 MB of 1024.0 MB free plan · 10%/)).toBeInTheDocument();
    expect(screen.queryByText('Phone reminders')).toBeNull();
  });

  it('uses the total of every stored file once the server sends it, and warns from that', async () => {
    await open({ storedBytes: 900 * 1024 * 1024, storedFiles: 40 });
    expect(screen.getByText(/900.0 MB of 1024.0 MB free plan · 88%/)).toBeInTheDocument();
    expect(screen.getByText(/Close to the free plan limit/)).toBeInTheDocument();
  });

  it('says when the phone reminders last worked', async () => {
    await open({ reminders: { lastRun: '2026-12-29T11:37:00Z', lastGood: '2026-12-29T11:37:00Z', note: '' } });
    expect(screen.getByText('Working')).toBeInTheDocument();
    expect(screen.getByText('Last worked 29 Dec 2026, 04:37 PM')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['more than 2 hours ago', '2026-12-29T09:59:00Z', /Last worked 29 Dec 2026/, /have not worked for more than 2 hours\. Last word from the server: push key refused/],
    ['never', null, /No good run yet/, /have not worked yet\. Last word from the server: push key refused/],
  ])('warns, with the reason, when they last worked %s', async (_when, lastGood, hint, warning) => {
    await open({ reminders: { lastRun: '2026-12-29T11:37:00Z', lastGood, note: 'push key refused' } });
    expect(screen.getByRole('alert')).toHaveTextContent(warning);
    expect(screen.getByText('Stopped')).toBeInTheDocument();
    expect(screen.getByText(hint)).toBeInTheDocument();
  });

  it('shows nothing before the reminders have reported once', async () => {
    await open({ reminders: null });
    expect(screen.queryByText('Phone reminders')).toBeNull();
  });
});
