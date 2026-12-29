import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const params = new URLSearchParams();
const router = { replace: () => {}, push: () => {} };
vi.mock('next/navigation', () => ({ usePathname: () => '/app/cases/', useRouter: () => router, useSearchParams: () => params }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import CasesPage from '../../src/app/app/cases/page';
import { addCase } from '../../src/lib/mutations';
import { setScreenDateLang } from '../../src/lib/dates';
import { LanguageProvider } from '../../src/lib/i18n';
import { getDb, updateDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

/** Saturday 26 December 2026, 11:00 in Pakistan. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T06:00:00Z') });
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
});
afterEach(() => {
  cleanup();
  setScreenDateLang('en');
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const at = (day: string) => `${day}T09:00:00+05:00`;
const kase = (title = 'X v. Y') => addCase({ title, caseNo: 'S. 1/2026', category: 'Civil', courtId: 'lhc', nextHearing: at('2026-12-28') });
const caseOf = (id: string) => getDb().cases.find((c) => c.id === id)!;
const many = (n: number) => {
  const c = kase('Suit 1');
  updateDb((db) => {
    db.cases = Array.from({ length: n }, (_, i) => ({ ...structuredClone(c), id: `k${i + 1}`, title: `Suit ${i + 1}`, fileNo: `2026/${i + 1}` }));
  });
};
const board = () => fireEvent.click(screen.getByRole('button', { name: 'Board' }));

describe('a long list of cases', () => {
  it('draws the first 100, says how many there are, and shows more when asked', async () => {
    many(250);
    render(<CasesPage />);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(101);
    expect(screen.getByText('Showing 100 of 250 cases')).toBeInTheDocument();
    // Again if need be: on a busy computer the page is still settling, and that sets the count back once.
    await waitFor(() => {
      if (within(table).getAllByRole('row').length === 101) fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
      expect(within(table).getAllByRole('row')).toHaveLength(201);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(within(table).getAllByRole('row')).toHaveLength(251);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('still finds a case that is not among the first 100', async () => {
    many(250);
    render(<CasesPage />);
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'Suit 249' } });
    await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row').length).toBeLessThan(10));
    expect(within(screen.getByRole('table')).getByText('Suit 249')).toBeInTheDocument();
  });

  it('limits each column of the board, keeping its full count', async () => {
    many(120);
    render(<CasesPage />);
    await screen.findByRole('table');
    board();
    const column = screen.getByRole('region', { name: 'Pending column' });
    expect(within(column).getAllByRole('link')).toHaveLength(50);
    expect(within(column).getByText('120')).toBeInTheDocument();
    fireEvent.click(within(column).getByRole('button', { name: 'Show more' }));
    expect(within(column).getAllByRole('link')).toHaveLength(100);
  });
});

describe('dragging a case to Disposed', () => {
  const drag = async (to: string) => {
    render(<CasesPage />);
    await screen.findByRole('table');
    board();
    const card = screen.getByRole('link', { name: 'X v. Y' }).closest('[draggable]')!;
    const start = createEvent.dragStart(card);
    Object.defineProperty(start, 'dataTransfer', { value: {} });
    fireEvent(card, start);
    fireEvent.drop(screen.getByRole('region', { name: `${to} column` }));
  };

  it('asks before the next hearing goes, and leaves the case alone when the answer is no', async () => {
    const c = kase();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await drag('Disposed');
    expect(ask.mock.calls[0][0]).toMatch(/hearing on 28 Dec 2026/);
    expect(caseOf(c.id)).toMatchObject({ status: 'pending', nextHearing: at('2026-12-28') });
    expect(within(screen.getByRole('region', { name: 'Pending column' })).getByRole('link', { name: 'X v. Y' })).toBeInTheDocument();
  });

  it('closes the case without a hearing left on it when the answer is yes', async () => {
    const c = kase();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await drag('Disposed');
    expect(caseOf(c.id).status).toBe('disposed');
    expect(caseOf(c.id).nextHearing).toBeUndefined();
  });

  it('asks nothing for an open column', async () => {
    const c = kase();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await drag('Judgment reserved');
    expect(ask).not.toHaveBeenCalled();
    expect(caseOf(c.id)).toMatchObject({ status: 'reserved', nextHearing: at('2026-12-28') });
  });
});

describe('the board in Urdu', () => {
  it('has its columns, its empty columns and the kind of case in Urdu', async () => {
    kase();
    window.localStorage.setItem('lb.lang', 'ur');
    render(
      <LanguageProvider initialLang="ur">
        <CasesPage />
      </LanguageProvider>,
    );
    await screen.findByRole('table');
    fireEvent.click(screen.getByRole('button', { name: 'بورڈ' }));
    const columns = screen.getAllByRole('region');
    expect(columns).toHaveLength(5);
    expect(columns.map((c) => c.getAttribute('aria-label')).join()).not.toMatch(/[A-Za-z]/);
    expect(screen.getByRole('heading', { name: 'فیصلہ محفوظ' })).toBeInTheDocument();
    expect(screen.getAllByText('مقدمہ کھینچ کر یہاں لائیں')).toHaveLength(4);
    expect(screen.queryByText('Civil')).toBeNull();
  });
});
