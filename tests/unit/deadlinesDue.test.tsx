import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSamplePractice } from '../fixtures/samplePractice';

vi.mock('next/navigation', () => ({ usePathname: () => '/app/', useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import DashboardPage from '../../src/app/app/page';
import DeadlinesAndTasksPage from '../../src/app/app/tasks/page';
import TodayPage from '../../src/app/app/today/page';
import { addDays, todayKey } from '../../src/lib/dates';
import { computeDeadline } from '../../src/lib/deadlines';
import { getDb, updateDb } from '../../src/lib/store';

/** Move the sample countdown so that `left` days remain (negative: that many days gone). */
function leave(left: number) {
  updateDb((db) => {
    const d = db.deadlines[0];
    delete d.copyAppliedOn;
    delete d.copyReadyOn;
    d.orderDate = addDays(d.orderDate, left - computeDeadline(d, todayKey()).daysLeft);
  });
  return getDb().cases.find((c) => c.id === getDb().deadlines[0].caseId)!.title;
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  loadSamplePractice();
});
afterEach(() => vi.unstubAllGlobals());

describe('a limitation countdown about to run out', () => {
  it.each([
    ['Dashboard', DashboardPage],
    ['Today', TodayPage],
  ])('is shown on %s', async (_, Page) => {
    const title = leave(0);
    render(<Page />);
    const card = (await screen.findByText('Last day to file is close')).closest('section') as HTMLElement;
    expect(within(card).getByText(title)).toBeInTheDocument();
    expect(card).toHaveTextContent('Last day is today');
  });

  it('is counted on the Limitation tab, which is not the tab that opens', async () => {
    leave(-3);
    render(<DeadlinesAndTasksPage />);
    expect(await screen.findByRole('tab', { name: 'Limitation deadlines 1 urgent or overdue' })).toBeInTheDocument();
  });

  it('says nothing while the last day is far off, or once it is filed', async () => {
    leave(20);
    const { unmount } = render(<TodayPage />);
    await screen.findByText('Today’s hearings');
    expect(screen.queryByText('Last day to file is close')).toBeNull();
    unmount();
    leave(2);
    updateDb((db) => void (db.deadlines[0].filedOn = todayKey()));
    render(<TodayPage />);
    await screen.findByText('Today’s hearings');
    expect(screen.queryByText('Last day to file is close')).toBeNull();
  });
});
