/** What clients are told, and what the calendar is offered, for a coming hearing. */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSamplePractice } from '../fixtures/samplePractice';

const list = vi.hoisted(() => ({ dropped: [] as { caseId: string; date: string }[] }));
vi.mock('next/navigation', () => ({ usePathname: () => '/app/today/', useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));
vi.mock('../../src/components/causelist/useAutoCauseLists', () => ({ useAutoCauseLists: () => ({ analysis: { dropped: list.dropped } }) }));
vi.mock('../../src/components/causelist/AutoCauseListPanel', () => ({ AutoCauseListAlert: () => null }));

import TodayPage from '../../src/app/app/today/page';
import { CaseCalendarButton } from '../../src/components/reminders/CalendarButtons';
import { getDb } from '../../src/lib/store';

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T08:00:00+05:00'));
  loadSamplePractice();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The WhatsApp texts ready for tomorrow's clients. */
const texts = async () => {
  await screen.findByRole('link', { name: 'Send next' });
  return screen.getAllByRole('link', { name: 'WhatsApp' }).map((a) => decodeURIComponent(a.getAttribute('href')!.split('text=')[1]));
};

describe('client reminders on Today', () => {
  it('give the court room and serial number from the list', async () => {
    list.dropped = [];
    render(<TodayPage />);
    expect((await texts()).join()).toMatch(/Court room 2, serial 4/);
  });

  it('leave them out for a case the newer list no longer has', async () => {
    list.dropped = [{ caseId: 'k4', date: '2026-12-29' }, { caseId: 'k5', date: '2026-12-28' }];
    render(<TodayPage />);
    const all = (await texts()).join();
    expect(all).toContain(getDb().cases.find((c) => c.id === 'k4')!.title);
    expect(all).not.toMatch(/Court room 2, serial 4/);
    expect(all).toMatch(/Court room 9, serial 31/); // another day's list says nothing about tomorrow
  });
});

describe('Add to calendar', () => {
  it('is not offered for a decided or disposed case that still holds a date', () => {
    const c = getDb().cases.find((x) => x.id === 'k4')!;
    render(<CaseCalendarButton c={c} />);
    expect(screen.getByRole('button', { name: 'Add to calendar' })).toBeInTheDocument();
    for (const status of ['decided', 'disposed'] as const) expect(render(<CaseCalendarButton c={{ ...c, status }} />).container).toBeEmptyDOMElement();
  });
});
