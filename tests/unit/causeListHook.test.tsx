import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CauseListAutoSync } from '../../src/components/causelist/CauseListAutoSync';
import { AutoCauseListAlert, AutoCauseListPanel } from '../../src/components/causelist/AutoCauseListPanel';
import { sinceLastSync, useAutoCauseLists } from '../../src/components/causelist/useAutoCauseLists';
import { RoleProvider } from '../../src/components/shell/RoleProvider';
import type { DayFile, IndexFile } from '../../src/lib/autoCauseList';
import { addDays, pktIso, todayKey } from '../../src/lib/dates';
import { addCase } from '../../src/lib/mutations';
import type { SavedEntry } from '../../src/lib/causeList';
import { getDb, subscribe, updateDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

/** What the site serves in a test: the day files by path, or 'offline'. */
let site: { index: IndexFile; files: Record<string, DayFile | 'lost'> } | 'offline' = 'offline';
let asked: string[] = [];
let start = Date.parse('2026-11-23T04:00:00Z');

const sleep = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

function publish(date: string, srNo: number, fetchedAt: string) {
  const file: DayFile = { court: 'ihc', date, fetchedAt, entries: [{ bench: 'Bench A', courtRoom: '3', srNo, caseNo: 'W.P. 5490/2026', title: 'Zahid Traders v. CIR' }] };
  const path = `ihc/${date}.json`;
  site = { index: { generatedAt: fetchedAt, files: [{ court: 'ihc', date, count: 468, fetchedAt, path }] }, files: { [path]: file } };
}
const lose = (path: string) => {
  if (site !== 'offline') site.files[path] = 'lost';
};

function Page({ day }: { day: string }) {
  const auto = useAutoCauseLists();
  return (
    <>
      <div data-testid="alert">
        <AutoCauseListAlert auto={auto} />
      </div>
      <AutoCauseListPanel day={day} auto={auto} />
    </>
  );
}

const show = (ui: React.ReactNode) => render(<RoleProvider initialRole="senior">{ui}</RoleProvider>);

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  asked = [];
  start += 7 * 24 * 60 * 60 * 1000; // another day for each test: downloads are shared per day
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(url);
      if (site === 'offline') throw new TypeError('Failed to fetch');
      if (url === '/cause-lists/index.json') return new Response(JSON.stringify(site.index));
      const f = site.files[url.replace('/cause-lists/', '')];
      return f && f !== 'lost' ? new Response(JSON.stringify(f)) : new Response('', { status: 404 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const addListed = (date: string) => addCase({ title: 'Zahid Traders v. Federation', caseNo: 'W.P. 5490/2026', category: 'Tax', courtId: 'ihc', nextHearing: pktIso(date) });

describe('two copies of the checker (the app layout and the page)', () => {
  it('settle on the newer list instead of overwriting each other', async () => {
    const day = addDays(todayKey(), 1);
    addListed(day);
    publish(day, 12, '2026-11-01T04:00:00.000Z');
    const view = show(<CauseListAutoSync />);
    await waitFor(() => expect(getDb().causeList[0]?.srNo).toBe(12));

    // The court issues the list again; she opens the page 11 minutes later.
    vi.setSystemTime(start + 11 * 60_000);
    publish(day, 9, '2026-11-01T09:34:00.000Z');
    let saves = 0;
    const off = subscribe(() => saves++);
    view.rerender(
      <RoleProvider initialRole="senior">
        <CauseListAutoSync />
        <Page day={day} />
      </RoleProvider>,
    );
    await waitFor(() => expect(getDb().causeList[0]?.srNo).toBe(9));
    await sleep(300);
    off();
    expect(getDb().causeList[0]?.srNo).toBe(9);
    expect(saves).toBeLessThanOrEqual(2);
  });
});

describe('another device', () => {
  /** What sync brings in from a phone that read the list at another time. */
  const synced = (day: string, srNo: number, fetchedAt?: string) =>
    act(() =>
      updateDb((db) => {
        const old = db.causeList[0];
        db.causeList = [{ ...old, date: day, srNo, fetchedAt } as SavedEntry];
      }),
    );

  it('with an older list is put right once, and with a newer one is left alone', async () => {
    const day = addDays(todayKey(), 1);
    addListed(day);
    publish(day, 9, '2026-11-01T09:34:00.000Z');
    show(<Page day={day} />);
    await waitFor(() => expect(getDb().causeList[0]?.srNo).toBe(9));
    synced(day, 12, '2026-11-01T04:00:00.000Z');
    await waitFor(() => expect(getDb().causeList[0]?.srNo).toBe(9));
    // the same old value again (a phone still on the old version of the app): no tug of war
    synced(day, 12);
    await sleep(100);
    expect(getDb().causeList[0]?.srNo).toBe(12);
    synced(day, 5, '2026-11-01T13:00:00.000Z');
    await sleep(100);
    expect(getDb().causeList[0]?.srNo).toBe(5);
  });
});

describe('a check that fails', () => {
  it('says the list was not read, does not count as a check, and tries again when the signal returns', async () => {
    const day = addDays(todayKey(), 1);
    addListed(addDays(day, 9));
    publish(day, 12, '2026-11-01T04:00:00.000Z');
    const good = site;
    site = 'offline';
    show(<Page day={day} />);
    expect(await screen.findByText(/Could not check (the courts' lists|for newer lists)/)).toBeInTheDocument();
    expect(screen.queryByText(/no list here yet|not published yet|not fetched automatically/)).toBeNull();
    expect(screen.getByTestId('alert')).toHaveTextContent(/Could not check/);
    expect(sinceLastSync()).toBe(Infinity);

    site = good;
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await screen.findByText('Listed on a different date than your diary')).toBeInTheDocument();
    expect(screen.getByTestId('alert')).not.toHaveTextContent(/Could not check/);
    expect(sinceLastSync()).toBeLessThan(1000);
  });

  it('never says a list was fetched when its file did not arrive', async () => {
    const day = addDays(todayKey(), 1);
    addListed(addDays(day, 9));
    publish(day, 12, '2026-11-01T04:00:00.000Z');
    lose(`ihc/${day}.json`);
    const first = show(<Page day={day} />);
    expect(await screen.findByText(/Could not check the IHC list for/)).toBeInTheDocument();
    expect(screen.queryByText(/Fetched automatically/)).toBeNull();
    expect(screen.getByTestId('alert')).toHaveTextContent(/Could not check/);
    expect(sinceLastSync()).toBe(Infinity);

    // Opening the page again asks again, although the last check was a moment ago.
    first.unmount();
    asked = [];
    show(<Page day={day} />);
    await waitFor(() => expect(asked).toContain(`/cause-lists/ihc/${day}.json`));
  });

  it('names a failed list of another day too', async () => {
    const day = todayKey();
    addListed(addDays(day, 9));
    publish(addDays(day, 1), 12, '2026-11-01T04:00:00.000Z');
    lose(`ihc/${addDays(day, 1)}.json`);
    show(<Page day={day} />);
    expect(await screen.findByText(/Could not check the IHC list for/)).toBeInTheDocument();
  });
});
