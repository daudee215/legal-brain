import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const who = { role: 'senior' as 'senior' | 'junior' | 'clerk' };
vi.mock('next/navigation', () => ({ usePathname: () => '/app/munshi/', useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: who.role, plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Rashid', role: who.role } }),
}));

import MunshiPage from '../../src/app/app/munshi/page';
import { LOCKED_EVENT } from '../../src/lib/appLock';
import { addCase, recordOutcome } from '../../src/lib/mutations';
import { setCustomAccess } from '../../src/lib/permissions';
import { hearingsOn } from '../../src/lib/repo';
import { getDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

/** A pretend dictation service: `stops` counts how often it was told to stop. */
class FakeSpeech {
  static stops = 0;
  onend: (() => void) | null = null;
  start() {}
  abort() {}
  stop() {
    FakeSpeech.stops++;
    this.onend?.();
  }
}

/** Saturday 26 December 2026, 11:00 in Pakistan. */
const TODAY = '2026-12-26T09:00:00+05:00';
let id = '';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T06:00:00Z') });
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  who.role = 'senior';
  id = addCase({ title: 'Aslam v. Bashir', caseNo: 'S. 1/2026', category: 'Civil', courtId: 'lhc', nextHearing: TODAY }).id;
});
afterEach(() => {
  cleanup();
  setCustomAccess(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const hearings = () => getDb().cases.find((c) => c.id === id)!.hearings;
const next = () => getDb().cases.find((c) => c.id === id)!.nextHearing?.slice(0, 10);
const row = () => screen.findByRole('button', { name: /Aslam v\. Bashir/ });
const sheet = () => screen.findByRole('dialog');
const press = async (name: RegExp) => fireEvent.click(within(await sheet()).getByRole('button', { name }));
const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
async function give(date: string) {
  fireEvent.click(await row());
  await press(/Date given/);
  fireEvent.change((await sheet()).querySelector('input[type=date]')!, { target: { value: date } });
  await press(/^.*Save$/);
}

describe('Munshi Mode: a case already recorded today', () => {
  it('is marked, and a correction is added for today, never on the next date', async () => {
    render(<MunshiPage />);
    await give('2027-01-09');
    await gone();
    expect(await row()).toHaveTextContent('next date 9 Jan 2027');

    fireEvent.click(await row());
    expect(await sheet()).toHaveTextContent('already saved');
    await gone2();
    await give('2027-01-25');
    await gone();
    expect(hearings().map((h) => h.date.slice(0, 10))).toEqual(['2026-12-26', '2026-12-26']);
    expect(hearings()[1].proceedings).toMatch(/^Correction/);
    expect(next()).toBe('2027-01-25');
    expect(await hearingsOn('2027-01-09')).toEqual([]);
  });

  it('the same outcome is not saved twice, and Reserved asks before it removes the next date', async () => {
    render(<MunshiPage />);
    await give('2027-01-09');
    await gone();
    await give('2027-01-09');
    expect(await screen.findByRole('alert')).toHaveTextContent('already saved');
    expect(hearings()).toHaveLength(1);
    await press(/Back/);
    await press(/Judgment reserved/);
    expect(await sheet()).toHaveTextContent('removes the next date 9 Jan 2027');
    expect(next()).toBe('2027-01-09');
    await press(/^.*Save$/);
    await gone();
    expect(next()).toBeUndefined();
    expect(hearings()[1].date.slice(0, 10)).toBe('2026-12-26');
  });
});

describe('Munshi Mode: someone else records the case while the sheet is open', () => {
  it('shows it, and Reserved asks before it removes the date they gave', async () => {
    render(<MunshiPage />);
    fireEvent.click(await row());
    act(() => recordOutcome(id, { date: TODAY, proceedings: 'Adjourned', nextDate: '2027-01-09T09:00:00+05:00', authorId: 'm2' }));
    await waitFor(async () => expect(await sheet()).toHaveTextContent('already saved'));
    await press(/Judgment reserved/);
    expect(await sheet()).toHaveTextContent('removes the next date 9 Jan 2027');
    expect(next()).toBe('2027-01-09');
    expect(hearings()).toHaveLength(1);
  });
});

/** Close the sheet with Escape. */
async function gone2() {
  fireEvent.keyDown(window, { key: 'Escape' });
  await gone();
}

describe('Munshi Mode: what is typed', () => {
  it('a next date already past, or with a mistyped year, is refused', async () => {
    render(<MunshiPage />);
    await give('2026-01-10');
    expect(await screen.findByRole('alert')).toHaveTextContent('from today onwards');
    expect(hearings()).toHaveLength(0);
  });

  it('a double tap saves once', async () => {
    render(<MunshiPage />);
    fireEvent.click(await row());
    const b = within(await sheet()).getByRole('button', { name: /Judgment reserved/ });
    fireEvent.click(b);
    fireEvent.click(b);
    expect(hearings()).toHaveLength(1);
  });

  it('+30 days from a Friday lands on Monday, with the day shown', async () => {
    vi.setSystemTime(new Date('2026-12-18T06:00:00Z'));
    recordOutcome(id, { date: '2026-12-18T09:00:00+05:00', proceedings: 'x', nextDate: '2026-12-18T09:00:00+05:00', authorId: 'm1' });
    render(<MunshiPage />);
    fireEvent.click(await row());
    await press(/Date given/);
    await press(/\+30 days|\+30 دن/);
    expect((await sheet()).querySelector<HTMLInputElement>('input[type=date]')!.value).toBe('2027-01-18');
    expect(await sheet()).toHaveTextContent('Mon, 18 Jan 2027');
    fireEvent.change((await sheet()).querySelector('input[type=date]')!, { target: { value: '2027-01-17' } });
    expect(await sheet()).toHaveTextContent('This is a Sunday');
  });
});

describe('Munshi Mode: someone whose rights were taken away', () => {
  it('is told, instead of being shown buttons whose work is undone later', async () => {
    who.role = 'clerk';
    setCustomAccess({ clerk: ['documents.upload'] });
    render(<MunshiPage />);
    expect(await screen.findByText(/has not given you the right/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Diary note/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Aslam v\. Bashir/ })).toBeNull();
    expect(screen.getByText('Aslam v. Bashir')).toBeInTheDocument();
  });
});

describe('Munshi Mode: dictating a note', () => {
  it('stops when the app locks', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeSpeech);
    FakeSpeech.stops = 0;
    render(<MunshiPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Diary note/ }));
    await press(/Speak/);
    fireEvent(window, new Event(LOCKED_EVENT));
    expect(FakeSpeech.stops).toBe(1);
    expect(within(await sheet()).getByRole('button', { name: /Speak/ })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('Munshi Mode: keyboard', () => {
  it('a sheet takes the focus, keeps Tab inside, and gives the focus back', async () => {
    render(<MunshiPage />);
    const b = await row();
    b.focus();
    fireEvent.click(b);
    const s = await sheet();
    expect(s.contains(document.activeElement)).toBe(true);
    const all = [...s.querySelectorAll('button')];
    act(() => all.at(-1)!.focus());
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(all[0]);
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(all.at(-1));
    await gone2();
    expect(document.activeElement).toBe(b);
  });
});
