import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSamplePractice } from '../fixtures/samplePractice';

vi.mock('next/navigation', () => ({ usePathname: () => '/app/today/', useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import TodayPage from '../../src/app/app/today/page';
import { getDb, updateDb } from '../../src/lib/store';
import type { Case } from '../../src/types';

/** Two cases on 28 December, half an hour apart in two courts of Lahore. */
function twoCourts(a: Partial<Case>, b: Partial<Case> = {}) {
  updateDb((db) => {
    const [first, second] = ['k1', 'k2'].map((id) => db.cases.find((c) => c.id === id)!);
    Object.assign(first, { courtId: 'lhc', nextHearing: '2026-12-28T10:00:00+05:00', hearings: [], assignedTo: ['m1'] }, a);
    Object.assign(second, { courtId: 'cjl', nextHearing: '2026-12-28T10:30:00+05:00', hearings: [], assignedTo: ['m1'] }, b);
    db.cases = [first, second];
  });
}
const title = (id: string) => getDb().cases.find((c) => c.id === id)!.title;
const row = (box: HTMLElement, id: string) => within(box).getByText(title(id)).closest('li')!;

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-28T08:00:00+05:00'));
  loadSamplePractice();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('Today: two courts at once', () => {
  it('warns when one person holds both, and offers a colleague', async () => {
    twoCourts({});
    render(<TodayPage />);
    const box = await screen.findByRole('alert');
    expect(box).toHaveTextContent('Clash: 2 courts within two hours');
    expect(within(row(box, 'k1')).getByRole('button', { name: 'Assign to Bilal' })).toBeInTheDocument();
  });

  it('offers nobody for a private case, and says why', async () => {
    twoCourts({ private: true });
    render(<TodayPage />);
    const box = await screen.findByRole('alert');
    expect(within(row(box, 'k1')).queryByRole('button')).toBeNull();
    expect(row(box, 'k1')).toHaveTextContent('Only you can see this case. Share it with the chamber before you send someone.');
    expect(within(row(box, 'k2')).getByRole('button', { name: 'Assign to Bilal' })).toBeInTheDocument();
  });

  it('calms down once a colleague is on one of them', async () => {
    twoCourts({ assignedTo: ['m1', 'm2'] });
    render(<TodayPage />);
    expect(await screen.findByText('Clash covered: 2 courts, and there is someone for each')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Send someone to cover/)).toBeNull();
  });

  it('keeps warning when the only other person on a case is the clerk, who cannot appear', async () => {
    twoCourts({ assignedTo: ['m1', 'm3'] });
    render(<TodayPage />);
    const box = await screen.findByRole('alert');
    expect(box).toHaveTextContent('Ayesha Khan cannot be in both places.');
    expect(row(box, 'k1')).toHaveTextContent('Ayesha Khan, Rashid Mehmood');
  });

  it('says nothing when two people have a court each', async () => {
    twoCourts({}, { assignedTo: ['m2'] });
    render(<TodayPage />);
    await screen.findByText('Today’s hearings');
    expect(screen.queryByText(/clash/i)).toBeNull();
  });
});

describe('Today: the hearings and dates left open', () => {
  const heardToday = [{ date: '2026-12-28T09:00:00+05:00', proceedings: 'Saved early by mistake' }];

  it('still asks for the outcome when only an entry saved too early carries today’s date', async () => {
    twoCourts({ hearings: heardToday }, { courtId: 'lhc', nextHearing: '2027-01-11T10:00:00+05:00', hearings: heardToday });
    render(<TodayPage />);
    expect(await screen.findAllByRole('button', { name: 'Record outcome' })).toHaveLength(1);
    expect(screen.getAllByText('Outcome recorded')).toHaveLength(1);
    expect(screen.getByText(/2 hearings today · 1 recorded/)).toBeInTheDocument();
  });

  it('says to check a date that cannot be read, not a number of days', async () => {
    twoCourts({ nextHearing: '2026-02-31' }, { nextHearing: '2026-12-26T10:00:00+05:00' });
    const { container } = render(<TodayPage />);
    expect(await screen.findByText('Check the date')).toBeInTheDocument();
    expect(screen.getByText('2 days ago')).toBeInTheDocument();
    expect(container.textContent).not.toContain('NaN');
  });
});

describe('Today: opened from a reminders link', () => {
  const scrolled: string[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.id);
    };
  });
  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it('goes to the client reminders once they are on the page', async () => {
    window.location.hash = '#reminders';
    render(<TodayPage />);
    await waitFor(() => expect(scrolled).toEqual(['reminders']));
  });
  it('stays at the top otherwise', async () => {
    render(<TodayPage />);
    await screen.findByText('Today’s hearings');
    expect(scrolled).toEqual([]);
  });
});
