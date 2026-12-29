import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import { OutcomeDialog } from '../../src/components/outcome/OutcomeDialog';
import { LOCKED_EVENT } from '../../src/lib/appLock';
import { addCase, addClient } from '../../src/lib/mutations';
import { getDb } from '../../src/lib/store';
import type { Case, Client } from '../../src/types';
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
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T06:00:00Z') });
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const kase = (nextHearing?: string) => addCase({ title: 'X v. Y', caseNo: 'S. 1/2026', category: 'Civil', courtId: 'lhc', nextHearing });
const show = (c: Case, onClose = () => {}, client?: Client) => render(<OutcomeDialog c={c} client={client} onClose={onClose} />);
const saved = (c: Case) => getDb().cases.find((x) => x.id === c.id)!;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('Record outcome', () => {
  it('lets the hearing date be chosen: the listed day first, today at the latest', () => {
    const c = kase('2026-12-01T10:30:00+05:00');
    show(c);
    const day = screen.getByLabelText('Hearing date') as HTMLInputElement;
    expect(day.value).toBe('2026-12-01');
    expect(day.max).toBe('2026-12-26');
    type('Hearing date', '2026-12-26');
    press('Adjourned');
    press('+14 days');
    press('Save outcome');
    expect(saved(c).hearings[0]).toMatchObject({ date: '2026-12-26T10:30:00+05:00', nextDate: '2027-01-09T10:30:00+05:00' });
  });

  it('a case with a future or unreadable date starts at today', () => {
    const c = kase('2027-02-01T10:30:00+05:00');
    show(c);
    expect(screen.getByLabelText<HTMLInputElement>('Hearing date').value).toBe('2026-12-26');
    cleanup();
    show({ ...c, nextHearing: '20277-01-05T09:00:00+05:00' });
    expect(screen.getByLabelText<HTMLInputElement>('Hearing date').value).toBe('2026-12-26');
  });

  it('a double tap on Save records one hearing', () => {
    const c = kase('2026-12-26T09:00:00+05:00');
    show(c);
    press('Reserved');
    const b = screen.getByRole('button', { name: 'Save outcome' });
    fireEvent.click(b);
    fireEvent.click(b);
    expect(saved(c).hearings).toHaveLength(1);
  });

  it('a shortcut never lands on a Sunday, and a typed Sunday is pointed out', () => {
    vi.setSystemTime(new Date('2026-12-18T06:00:00Z'));
    show(kase('2026-12-18T09:00:00+05:00'));
    press('+30 days');
    expect(screen.getByLabelText<HTMLInputElement>('Next date').value).toBe('2027-01-18');
    expect(screen.getByText('Mon, 18 Jan 2027')).toBeInTheDocument();
    type('Next date', '2027-01-17');
    expect(screen.getByText(/This is a Sunday/)).toBeInTheDocument();
  });

  it('tells the client which day it was when the outcome is recorded late, and "Today" on the day itself', async () => {
    const client = addClient({ name: 'Ali Raza', phone: '0300-1234567' });
    for (const [day, words] of [['2026-12-01', 'Hearing on 1 Dec 2026: Adjourned'], ['2026-12-26', 'Today: Adjourned']]) {
      show(kase(`${day}T10:30:00+05:00`), undefined, client);
      press('Adjourned');
      press('+14 days');
      press('Save outcome');
      const sent = decodeURIComponent((await screen.findByRole('link', { name: /WhatsApp/ })).getAttribute('href')!);
      expect(sent).toContain(words);
      if (day !== '2026-12-26') expect(sent).not.toContain('Today');
      cleanup();
    }
  });

  it('stops listening when the app locks', () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeSpeech);
    FakeSpeech.stops = 0;
    const { unmount } = show(kase());
    press('Start voice note');
    expect(screen.getByRole('button', { name: 'Stop voice note' })).toBeInTheDocument();
    fireEvent(window, new Event(LOCKED_EVENT));
    expect(FakeSpeech.stops).toBe(1);
    expect(screen.getByRole('button', { name: 'Start voice note' })).toBeInTheDocument();
    unmount();
    window.dispatchEvent(new Event(LOCKED_EVENT));
    expect(FakeSpeech.stops).toBe(1);
  });

  it('takes the focus when it opens and gives it back when it closes', () => {
    const b = document.body.appendChild(document.createElement('button'));
    b.focus();
    const close = vi.fn();
    const { unmount } = show(kase(), close);
    const d = screen.getByRole('dialog');
    expect(d.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
    unmount();
    expect(document.activeElement).toBe(b);
    b.remove();
  });
});
