import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const who = { role: 'senior' as 'senior' | 'junior' | 'clerk' };
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: who.role, plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Rashid', role: who.role } }),
}));

import CauseListPage from '../../src/app/app/cause-list/page';
import { pktDateKey } from '../../src/lib/dates';
import { addCase } from '../../src/lib/mutations';
import { setCustomAccess } from '../../src/lib/permissions';
import { getDb, updateDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

const TODAY = '2026-11-23'; // a Monday
const TOMORROW = '2026-11-24';
const LINE = '15. WP No.30112 of 2026 Zahid Traders v. Federation of Pakistan';
const HEAD = 'LAHORE HIGH COURT, LAHORE\nCAUSE LIST FOR';
let id = '';

const diary = (caseId = id) => {
  const n = getDb().cases.find((c) => c.id === caseId)!.nextHearing;
  return n && pktDateKey(n);
};
const add = (courtId: string, nextHearing?: string, title = 'Zahid Traders v. Federation') =>
  addCase({ title, caseNo: 'W.P. 30112/2026', category: 'Tax', courtId, nextHearing: nextHearing && `${nextHearing}T09:00:00+05:00` }).id;

async function paste(text: string) {
  render(<CauseListPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Or paste the cause-list text' }));
  fireEvent.change(screen.getByLabelText('Cause-list text'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Find my cases' }));
}
const box = (title = 'Zahid Traders v. Federation') => screen.getByRole('checkbox', { name: new RegExp(title.replace(/\./g, '\\.')) });
const save = () => screen.getByRole('button', { name: /^Save (to|the dates)/ });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-23T04:00:00Z') });
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  who.role = 'senior';
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
});
afterEach(() => {
  cleanup();
  setCustomAccess(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a list brought in by the lawyer', () => {
  it('for another day than the page: says so, saves nothing until she chooses, then saves for the list’s day', async () => {
    id = add('lhc', TOMORROW);
    await paste(`${HEAD} TUESDAY 24-11-2026\nCOURT NO. 21\n${LINE}`);
    expect(await screen.findByText(/This list is for Tue, 24 Nov 2026, but this page is on Mon, 23 Nov 2026/)).toBeInTheDocument();
    expect(save()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Use Tue, 24 Nov 2026' }));
    await waitFor(() => expect(box()).toBeChecked());
    fireEvent.click(save());
    expect(diary()).toBe(TOMORROW);
    expect(getDb().causeList).toEqual([expect.objectContaining({ caseId: id, date: TOMORROW, courtRoom: '21', srNo: 15 })]);
  });

  it('never moves a later date without a tick, and shows both dates', async () => {
    id = add('lhc', '2026-12-10');
    await paste(`${HEAD} MONDAY 23-11-2026\nCOURT NO. 21\n${LINE}`);
    expect(await screen.findByText(/Your diary says Thu, 10 Dec 2026\. Saving changes it to Mon, 23 Nov 2026/)).toBeInTheDocument();
    expect(box()).not.toBeChecked();
    expect(save()).toBeDisabled();
    fireEvent.click(box());
    fireEvent.click(save());
    expect(diary()).toBe(TODAY);
  });

  it('asks for the day when the list does not give one', async () => {
    id = add('lhc');
    await paste(`COURT NO. 21\n${LINE}`);
    expect(await screen.findByText(/No date could be read on this list/)).toBeInTheDocument();
    expect(screen.getByText('Zahid Traders v. Federation')).toBeInTheDocument(); // still shown
    expect(save()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Use Tue, 24 Nov 2026' }));
    await waitFor(() => expect(save()).toBeEnabled());
    fireEvent.click(save());
    expect(diary()).toBe(TOMORROW);
  });

  it('does not take the day it was printed for the day of the list', async () => {
    id = add('lhc'); // no next date: a match would be ticked at once
    await paste(`23/11/2026, 18:45   Cause List\n${HEAD} THE DAY\n23/11/2026, 18:45   Cause List\nCOURT NO. 21\n${LINE}`);
    expect(await screen.findByText(/No date could be read on this list/)).toBeInTheDocument();
    expect(box()).not.toBeChecked();
    expect(save()).toBeDisabled();
  });

  it('is not held up by an old date standing alone in the list', async () => {
    id = add('lhc', TODAY);
    await paste(`${HEAD} MONDAY 23-11-2026\nCOURT NO. 21\n14. WP No.5 of 2026 Rahim v. Karim\n12-03-2025\n${LINE}`);
    await waitFor(() => expect(box()).toBeChecked());
    fireEvent.click(save());
    expect(getDb().causeList).toEqual([expect.objectContaining({ caseId: id, date: TODAY, srNo: 15 })]);
  });

  it('looks only in open cases of the court the list is from', async () => {
    id = add('lhc', TODAY);
    const other = add('ihc', TODAY, 'Someone Else v. Another');
    const shut = add('lhc', undefined, 'Closed Case v. State');
    updateDb((db) => {
      db.cases.find((c) => c.id === shut)!.status = 'disposed';
    });
    await paste(`${HEAD} MONDAY 23-11-2026\nCOURT NO. 21\n${LINE}`);
    await waitFor(() => expect(screen.getByLabelText('Which court is this list from?')).toHaveValue('lhc'));
    expect(screen.queryByRole('checkbox', { name: /Someone Else|Closed Case/ })).toBeNull();
    fireEvent.click(save());
    expect(getDb().causeList.map((e) => e.caseId)).toEqual([id]);
    expect(other).not.toBe(id);
  });

  it('does not take the list of a bench she has no cases in for the main seat’s', async () => {
    id = add('phc', TODAY, 'Naveed Jokhio v. State');
    await paste(`PESHAWAR HIGH COURT, MINGORA BENCH\nCAUSE LIST FOR MONDAY 23-11-2026\nCOURT NO. 1\n15. WP No.30112 of 2026`);
    await waitFor(() => expect(screen.getByLabelText('Which court is this list from?')).toHaveValue('any'));
    expect(box('Naveed Jokhio v. State')).not.toBeChecked();
  });

  it('does not tick a case with the same number and other parties', async () => {
    id = add('lhc', TODAY, 'Naveed Jokhio v. State');
    await paste(`${HEAD} MONDAY 23-11-2026\nCOURT NO. 21\n${LINE}`);
    expect(await screen.findByText(/Same case number, but the parties could not be confirmed/)).toBeInTheDocument();
    expect(box('Naveed Jokhio v. State')).not.toBeChecked();
  });

  it('does not take a line under another day’s heading for this day', async () => {
    id = add('lhc', TODAY);
    await paste(`${HEAD} MONDAY 23-11-2026\nCOURT NO. 2\n1. WP No.5 of 2026 Rahim v. Karim\nCAUSE LIST FOR TUESDAY 24-11-2026\nCOURT NO. 21\n${LINE}`);
    expect(await screen.findByText('On this list under Tue, 24 Nov 2026')).toBeInTheDocument();
    expect(box()).toBeDisabled();
    expect(save()).toBeDisabled();
  });
});

describe('left open overnight', () => {
  const dayShown = () => screen.getByLabelText<HTMLInputElement>('Pick a date').value;
  const nextMorning = async () => {
    vi.setSystemTime(new Date('2026-11-24T03:00:00Z'));
    await act(async () => void window.dispatchEvent(new Event('focus')));
  };

  it('the page moves to the new day', async () => {
    id = add('lhc', TOMORROW);
    render(<CauseListPage />);
    await screen.findByRole('button', { name: 'Or paste the cause-list text' });
    expect(dayShown()).toBe(TODAY);
    await nextMorning();
    await waitFor(() => expect(dayShown()).toBe(TOMORROW));
    expect(await screen.findByText(/Zahid Traders v\. Federation/)).toBeInTheDocument();
  });

  it('but stays on a day she chose', async () => {
    render(<CauseListPage />);
    await screen.findByRole('button', { name: 'Or paste the cause-list text' });
    fireEvent.change(screen.getByLabelText('Pick a date'), { target: { value: '2026-12-01' } });
    await nextMorning();
    expect(dayShown()).toBe('2026-12-01');
  });
});

describe('a clerk', () => {
  beforeEach(() => {
    who.role = 'clerk';
  });

  it('can save the date, which reaches the server, and is told that room and serial cannot be saved', async () => {
    id = add('lhc', '2026-12-10');
    await paste(`${HEAD} MONDAY 23-11-2026\nCOURT NO. 21\n${LINE}`);
    expect(await screen.findByText(/Court room and serial number must be saved by a senior or junior/)).toBeInTheDocument();
    fireEvent.click(box());
    fireEvent.click(save());
    expect(diary()).toBe(TODAY);
    expect(getDb().causeList).toEqual([]);
    expect(await screen.findByText(/Next date set to 23 Nov 2026/)).toBeInTheDocument();
  });

  it('is not told anything was saved when the dates were already right', async () => {
    id = add('lhc', TODAY);
    await paste(`${HEAD} MONDAY 23-11-2026\nCOURT NO. 21\n${LINE}`);
    await waitFor(() => expect(box()).toBeChecked());
    fireEvent.click(save());
    expect(await screen.findByText('The next dates were already right. Nothing was changed.')).toBeInTheDocument();
    expect(getDb().causeList).toEqual([]);
  });

  it('without the right to record dates sees the matches and no save button', async () => {
    setCustomAccess({ clerk: ['documents.upload'] });
    id = add('lhc', TODAY);
    await paste(`${HEAD} MONDAY 23-11-2026\nCOURT NO. 21\n${LINE}`);
    expect(await screen.findByText('A senior or junior must save these.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Save (to|the dates)/ })).toBeNull();
  });
});
