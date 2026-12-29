import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSamplePractice } from '../fixtures/samplePractice';

vi.mock('next/navigation', () => ({ usePathname: () => '/app/diary/', useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import DiaryPage from '../../src/app/app/diary/page';
import { LanguageProvider } from '../../src/lib/i18n';
import { addDiary, recordOutcome } from '../../src/lib/mutations';
import { getDb, updateDb } from '../../src/lib/store';

const at = (iso: string) => vi.setSystemTime(new Date(iso));
/** The hearings listed for the open day, as "time title". */
const hearings = () => {
  const list = screen.getByRole('heading', { name: 'Hearings' }).nextElementSibling as HTMLElement;
  return list.tagName === 'UL' ? within(list).getAllByRole('listitem').map((li) => li.textContent!.trim()) : [list.textContent];
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  at('2026-12-25T20:00:00+05:00');
  loadSamplePractice();
});
afterEach(() => vi.useRealTimers());

describe('Digital Diary', () => {
  it('moves on to the new day when it was left open overnight', async () => {
    render(<DiaryPage />);
    expect(await screen.findByText('Add a note for 25 Dec 2026')).toBeInTheDocument();
    at('2026-12-26T08:30:00+05:00');
    await waitFor(() => {
      window.dispatchEvent(new Event('focus'));
      expect(screen.getByText('Add a note for 26 Dec 2026')).toBeInTheDocument();
    });
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'Collect the copy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(getDb().diary.find((d) => d.text === 'Collect the copy')?.date).toBe('2026-12-26T08:30:00+05:00');
  });

  it('leaves a day the lawyer picked open', async () => {
    render(<DiaryPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^10 Dec 2026/ }));
    at('2026-12-26T08:30:00+05:00');
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(screen.getByText('Add a note for 10 Dec 2026')).toBeInTheDocument();
  });

  it('keeps a hearing on its day after the outcome is recorded, in time order', async () => {
    // The 11:00 case is stored before the 9:00 one.
    updateDb((db) => void db.cases.sort((a, b) => (b.nextHearing ?? '').localeCompare(a.nextHearing ?? '')));
    render(<DiaryPage />);
    await screen.findByText('10:30 AM');
    const before = hearings();
    expect(before.map((x) => x!.slice(0, 8))).toEqual(['09:00 AM', '10:30 AM', '11:00 AM']);
    // Wait for the page to have read the changed practice, not the rows it showed before.
    await act(async () => {
      for (const c of getDb().cases.filter((x) => x.nextHearing?.startsWith('2026-12-25'))) recordOutcome(c.id, { date: c.nextHearing!, proceedings: 'Adjourned.', nextDate: '2027-01-15', authorId: 'm1' });
    });
    expect(await screen.findByRole('button', { name: '25 Dec 2026, Hearing, Note' })).toBeInTheDocument();
    expect(hearings()).toEqual(before);
  });

  it('gives no time for a past hearing saved without one', async () => {
    updateDb((db) => void db.cases[0].hearings.push({ date: '2026-12-09', proceedings: 'Arguments heard.' }));
    render(<DiaryPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^9 Dec 2026/ }));
    await vi.waitFor(() => expect(hearings()).toEqual([getDb().cases[0].title]));
  });

  it('marks the days with a hearing or a note, in words for a screen reader and with dots that can be seen', async () => {
    addDiary({ text: 'Call the client', authorId: 'm1', date: '2026-12-14T10:00:00+05:00' });
    render(<DiaryPage />);
    const day = await screen.findByRole('button', { name: '14 Dec 2026, Note' });
    expect(day.querySelector('span span')?.className).toMatch(/\bbg-ok\b/);
    expect(await screen.findByRole('button', { name: '25 Dec 2026, Hearing, Note' })).toBeInTheDocument();
  });

  it('names the case number beside each title when a note is linked or edited', async () => {
    const c = getDb().cases[0];
    addDiary({ text: 'Call the client', authorId: 'm1', date: '2026-12-25T21:00:00+05:00' });
    render(<DiaryPage />);
    const label = `${c.title} (${c.caseNo})`;
    expect(within(await screen.findByRole('combobox', { name: 'Link to case' })).getByRole('option', { name: label })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^Edit note of/ })[0]);
    expect(within(screen.getByRole('dialog')).getByRole('option', { name: label })).toBeInTheDocument();
  });

  it('turns the month arrows round in Urdu, where the row runs from right to left', async () => {
    window.localStorage.setItem('lb.lang', 'ur');
    render(
      <LanguageProvider initialLang="ur">
        <DiaryPage />
      </LanguageProvider>,
    );
    for (const name of ['پچھلا مہینہ', 'اگلا مہینہ']) expect((await screen.findByRole('button', { name })).querySelector('svg')).toHaveClass('rtl:rotate-180');
    window.localStorage.removeItem('lb.lang');
  });
});
