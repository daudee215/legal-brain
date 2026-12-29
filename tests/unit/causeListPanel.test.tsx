import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoCauseListAlert, AutoCauseListPanel } from '../../src/components/causelist/AutoCauseListPanel';
import { FullCauseList } from '../../src/components/causelist/FullCauseList';
import type { AutoCauseLists } from '../../src/components/causelist/useAutoCauseLists';
import { courts } from '../../src/data/courts';
import type { DayFile, Finding } from '../../src/lib/autoCauseList';
import { LanguageProvider } from '../../src/lib/i18n';
import type { Case } from '../../src/types';

const TODAY = '2026-11-23';
const TOMORROW = '2026-11-24';
const mk = (id: string, caseNo: string, title: string, courtId = 'ihc', nextHearing?: string): Case => ({
  id, chamberId: 'ch', caseNo, title, category: 'Tax', courtId, judge: '', status: 'pending', stage: 'Filing', filedOn: '2026-01-01', nextHearing, clientId: 'cl', assignedTo: [], hearings: [],
});
const CASE = mk('a', 'W.P. 5490/2026', 'Zahid Traders v. CIR', 'ihc', '2026-12-10T09:00:00+05:00');
const hit = { caseId: 'a', kind: 'matched' as const, page: 1, line: '12 W.P. 5490/2026 Zahid Traders', srNo: 12, courtRoom: '3', bench: 'Bench A' };
const finding = (over: Partial<Finding> = {}): Finding => ({ caseId: 'a', court: 'ihc', date: TOMORROW, hit, diaryDay: '2026-12-10', ...over });

function auto(over: Partial<AutoCauseLists> = {}, analysis: Partial<NonNullable<AutoCauseLists['analysis']>> = {}): AutoCauseLists {
  const row = { court: 'ihc', date: TOMORROW, count: 468, fetchedAt: '2026-11-23T04:34:00.000Z', path: 'ihc/x.json' };
  return {
    ready: true,
    analysis: { toSave: [], sameDay: [], otherDay: [], possible: [], dropped: [], ...analysis },
    download: { index: { generatedAt: 'x', files: [row] }, files: [], checkedAt: '2026-11-23T05:00:00.000Z', indexFailed: false, failed: [] },
    relevant: ['ihc'],
    canEdit: true,
    cases: [CASE],
    courts,
    accept: vi.fn(),
    dismiss: vi.fn(),
    dismissDropped: vi.fn(),
    refresh: vi.fn(),
    ...over,
  };
}
const show = (ui: React.ReactNode) => render(<LanguageProvider>{ui}</LanguageProvider>);
const urdu = () => window.localStorage.setItem('lb.lang', 'ur');

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe('the automatic list panel', () => {
  it('asks before a click moves the next date to an earlier day, and not for a later one', () => {
    const a = auto({}, { otherDay: [finding()] });
    show(<AutoCauseListPanel day={TODAY} auto={a} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update next date' }));
    expect(a.accept).not.toHaveBeenCalled();
    const box = within(screen.getByRole('alertdialog'));
    expect(box.getByText(/Your diary says Thu, 10 Dec 2026\. This changes it to Tue, 24 Nov 2026/)).toBeInTheDocument();
    fireEvent.click(box.getByRole('button', { name: 'Update next date' }));
    expect(a.accept).toHaveBeenCalledTimes(1);
  });

  it('updates at once when the listed day is later', () => {
    const a = auto({}, { otherDay: [finding({ diaryDay: TODAY })] });
    show(<AutoCauseListPanel day={TODAY} auto={a} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update next date' }));
    expect(a.accept).toHaveBeenCalledTimes(1);
  });

  it('asks before "this is my case" moves the next date, even to a later day', () => {
    const a = auto({}, { possible: [finding({ diaryDay: TODAY, hit: { ...hit, kind: 'possible' } })] });
    show(<AutoCauseListPanel day={TODAY} auto={a} />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, this is my case' }));
    expect(a.accept).not.toHaveBeenCalled();
    const box = within(screen.getByRole('alertdialog', { name: 'Change the next date?' }));
    fireEvent.click(box.getByRole('button', { name: 'Yes, this is my case' }));
    expect(a.accept).toHaveBeenCalledTimes(1);
  });

  it('confirms a possible match on the diary day at once: no date changes', () => {
    const a = auto({}, { possible: [finding({ diaryDay: TOMORROW, hit: { ...hit, kind: 'possible' } })] });
    show(<AutoCauseListPanel day={TODAY} auto={a} />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, this is my case' }));
    expect(a.accept).toHaveBeenCalledTimes(1);
  });

  it('says why a match is only possible, and what the diary says', () => {
    show(<AutoCauseListPanel day={TODAY} auto={auto({}, { possible: [finding({ hit: { ...hit, kind: 'possible', sameNo: true } })] })} />);
    expect(screen.getByText(/Your case number is on the list for Tue, 24 Nov 2026, but the parties look different/)).toBeInTheDocument();
    expect(screen.getByText('Your diary says Thu, 10 Dec 2026')).toBeInTheDocument();
  });

  it('says when only an application in a case with her number is listed, and before which bench', () => {
    show(<AutoCauseListPanel day={TODAY} auto={auto({}, { possible: [finding({ hit: { ...hit, kind: 'possible', application: true, bench: 'Mr. Justice X (Multan)' } })] })} />);
    expect(screen.getByText(/An application in a case with your case's number is on the list for Tue, 24 Nov 2026/)).toBeInTheDocument();
    expect(screen.getByText('Mr. Justice X (Multan)')).toBeInTheDocument();
  });

  it('shows a case that a newer list no longer has', () => {
    const d = {
      caseId: 'a', court: 'ihc', date: TOMORROW, fetchedAt: '2026-11-23T09:34:00.000Z',
      entry: { date: TOMORROW, courtId: 'ihc', bench: 'Bench B', courtRoom: '3', srNo: 12, caseId: 'a' },
    };
    const a = auto({}, { dropped: [d] });
    show(
      <>
        <AutoCauseListPanel day={TODAY} auto={a} />
        <div data-testid="alert">
          <AutoCauseListAlert auto={a} />
        </div>
      </>,
    );
    expect(screen.getByText(/Not on the IHC list for Tue, 24 Nov 2026 fetched at 02:34 PM · 23 Nov 2026/)).toBeInTheDocument();
    expect(screen.getByText('From the earlier list: Court 3 · Sr. 12')).toBeInTheDocument();
    expect(screen.getByText('Bench B')).toBeInTheDocument();
    expect(screen.getByTestId('alert')).toHaveTextContent("1 case is no longer on the court's list for its date.");
    fireEvent.click(screen.getByRole('button', { name: 'Checked, hide this' }));
    expect(a.dismissDropped).toHaveBeenCalledWith(d);
  });

  it('says it could not check when the very first download fails', () => {
    const a = auto({ download: { index: null, files: [], checkedAt: '2026-11-23T05:00:00.000Z', indexFailed: true, failed: [] } });
    show(<AutoCauseListPanel day={TODAY} auto={a} />);
    expect(screen.getByRole('alert')).toHaveTextContent("Could not check the courts' lists. Check your connection and try again.");
    expect(screen.queryByText(/Checking the published lists/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(a.refresh).toHaveBeenCalled();
  });

  it('never tells her to rely on lists it does not have for one of her courts', () => {
    show(<AutoCauseListPanel day={TODAY} auto={auto({ relevant: ['ict-east'] })} />);
    expect(screen.getByText(/no list here yet\. Upload its list below\./)).toBeInTheDocument();
  });

  it('says when the court’s site could not be read, or only partly, instead of "not published yet"', () => {
    const a = auto({ relevant: ['ihc', 'lhc', 'phc'] });
    a.download!.index = {
      generatedAt: 'x',
      files: [{ court: 'lhc', date: TODAY, count: 900, fetchedAt: '2026-11-23T04:34:00.000Z', path: 'lhc/x.json', missing: ['Multan', 'Rawalpindi'] }],
      checks: [
        { court: 'ihc', date: TODAY, at: '2026-11-23T04:34:00.000Z', result: 'failed' },
        { court: 'phc', date: TODAY, at: '2026-11-23T04:34:00.000Z', result: 'none' },
      ],
    };
    const { unmount } = show(<AutoCauseListPanel day={TODAY} auto={a} />);
    expect(screen.getByText(/IHC: the court's website could not be read for 23 Nov 2026/)).toBeInTheDocument();
    expect(screen.getByText(/Could not read: Multan, Rawalpindi\./)).toBeInTheDocument();
    // with the time the court was asked, not the time this list was downloaded
    expect(screen.getByText('PHC: list for 23 Nov 2026 not published when we last asked (09:34 AM · 23 Nov 2026)')).toBeInTheDocument();
    expect(screen.queryByText(/not published yet/)).toBeNull();
    expect(screen.queryByText(/read there earlier are kept/)).toBeNull();
    unmount();
    // rows from an earlier reading are still in the list
    a.download!.files = [{ court: 'lhc', date: TODAY, fetchedAt: '2026-11-23T04:34:00.000Z', missing: ['Multan', 'Rawalpindi'], entries: [{ srNo: 1, caseNo: 'W.P. 1/2026', fetchedAt: '2026-11-22T14:00:00.000Z' }] }];
    show(<AutoCauseListPanel day={TODAY} auto={a} />);
    expect(screen.getByText(/Could not read: Multan, Rawalpindi\..*Cases read there earlier are kept\./)).toBeInTheDocument();
  });

  it('a list that was read but is not in the index is never called "not published"', () => {
    const a = auto();
    a.download!.index = { generatedAt: 'x', files: [], checks: [{ court: 'ihc', date: TODAY, at: '2026-11-23T04:34:00.000Z', result: 'ok' }] };
    show(<AutoCauseListPanel day={TODAY} auto={a} />);
    expect(screen.getByText(/IHC: the court's website could not be read for 23 Nov 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/not published/)).toBeNull();
  });

  it('an older index without the results of its checks still says "not published yet"', () => {
    show(<AutoCauseListPanel day={TODAY} auto={auto()} />);
    expect(screen.getByText(/IHC: list for 23 Nov 2026 not published yet/)).toBeInTheDocument();
  });

  it('is in Urdu throughout when the app is in Urdu', async () => {
    urdu();
    const a = auto({}, { otherDay: [finding()], possible: [finding({ hit: { ...hit, kind: 'possible' } })], sameDay: [finding({ date: TODAY })] });
    const { container } = show(
      <>
        <AutoCauseListPanel day={TODAY} auto={a} />
        <AutoCauseListAlert auto={a} />
      </>,
    );
    await screen.findByText('فہرست کی تاریخ آپ کی ڈائری سے مختلف ہے');
    expect(screen.getByText(/عدالت کی فہرست میں تاریخ:.*24 نومبر 2026/)).toBeInTheDocument();
    expect(screen.getAllByText(/آپ کی ڈائری میں تاریخ:.*10 دسمبر 2026/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /اگلی تاریخ بدلیں/ })).toHaveLength(1);
    // What stays in English is the court's own line, the case's title and number, and the court's short name.
    const own = [hit.line, CASE.title, CASE.caseNo, 'IHC', hit.bench];
    const left = own.reduce((s, x) => s.split(x).join(' '), container.textContent ?? '');
    expect(left.match(/[A-Za-z]{3,}/g) ?? []).toEqual([]);
    for (const b of screen.getAllByRole('button')) expect(own.reduce((s, x) => s.split(x).join(' '), b.getAttribute('aria-label') ?? '')).not.toMatch(/[A-Za-z]{3,}/);
  });
});

describe('the full list', () => {
  const file = (over: Partial<DayFile> = {}): DayFile => ({
    court: 'ihc', date: TODAY, fetchedAt: '2026-11-23T04:34:00.000Z',
    entries: [{ srNo: 12, courtRoom: '3', bench: 'Bench A', caseNo: 'W.P. 5490/2026', title: 'Zahid Traders v. CIR' }],
    ...over,
  });
  const serve = (f: DayFile) =>
    vi.stubGlobal('fetch', vi.fn(async (u: string) =>
      new Response(JSON.stringify(u.endsWith('index.json') ? { generatedAt: 'x', files: [{ court: f.court, date: f.date, count: f.entries?.length, fetchedAt: f.fetchedAt, path: `${f.court}/${f.date}.json` }] } : f)),
    ));

  it('does not call a failed download "no lists published", and can try again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    show(<FullCauseList day={TODAY} cases={[CASE]} courts={courts} />);
    expect(await screen.findByText('Could not load the lists. Check your connection and try again.')).toBeInTheDocument();
    expect(screen.queryByText('No lists published yet')).toBeNull();
    serve(file());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Your case')).toBeInTheDocument();
  });

  it('names the parts that could not be read, and when the rows kept from before were fetched', async () => {
    serve(file({
      court: 'lhc', missing: ['Multan'],
      entries: [
        { srNo: 1, bench: 'Bench A', caseNo: 'W.P. 1/2026', title: 'Naveed v. Gul' },
        { srNo: 2, bench: 'Bench B (Multan)', caseNo: 'W.P. 2/2026', title: 'Kashif v. Rafiq', fetchedAt: '2026-11-22T14:00:00.000Z' },
      ],
    }));
    show(<FullCauseList day={TODAY} cases={[]} courts={courts} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not read: Multan. Please check these with the court. Cases read there earlier are kept.');
    const old = await screen.findAllByText('Fetched 07:00 PM · 22 Nov 2026');
    expect(old).toHaveLength(1);
    expect(old[0].closest('li')).toHaveTextContent('Kashif v. Rafiq');
  });

  it('does not say "no lists published" when the courts’ sites could not be read', async () => {
    const index = (result: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ generatedAt: 'x', files: [], checks: [{ court: 'ihc', date: TODAY, at: '2026-11-23T04:34:00.000Z', result }] }))));
    index('failed');
    const { unmount } = show(<FullCauseList day={TODAY} cases={[]} courts={courts} />);
    expect(await screen.findByText('No list could be read')).toBeInTheDocument();
    expect(screen.queryByText('No lists published yet')).toBeNull();
    unmount();
    index('none');
    show(<FullCauseList day={TODAY} cases={[]} courts={courts} />);
    expect(await screen.findByText('No lists published yet')).toBeInTheDocument();
  });

  it('marks only the row whose parties are hers when a district number is used twice', async () => {
    const malir = 'karachi-malir-district';
    serve(file({
      court: malir,
      entries: [
        { srNo: 1, bench: 'ASJ-I', caseNo: 'Civil Suit 10/2026', title: 'Naveed Jokhio v. Gul Hassan' },
        { srNo: 2, bench: 'ASJ-II', caseNo: 'Civil Suit 10/2026', title: 'Kashif Mehmood v. Rafiq Traders' },
      ],
    }));
    show(<FullCauseList day={TODAY} cases={[mk('m', 'Civil Suit 10/2026', 'Kashif Mehmood v. Rafiq Traders', malir)]} courts={courts} />);
    const badge = await screen.findByText('Your case');
    expect(screen.getAllByText('Your case')).toHaveLength(1);
    expect(badge.closest('li')).toHaveTextContent('Kashif Mehmood');
  });

  it('is in Urdu when the app is in Urdu', async () => {
    urdu();
    serve(file({ fetchedAt: '2026-11-23T04:35:00.000Z' }));
    const { container } = show(<FullCauseList day={TODAY} cases={[CASE]} courts={courts} />);
    expect(await screen.findByText('آپ کا مقدمہ')).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector('option')).toHaveTextContent('پیر'));
    const own = ['W.P. 5490/2026', 'Zahid Traders v. CIR', 'Bench A', courts.find((c) => c.id === 'ihc')!.name];
    const left = own.reduce((s, x) => s.split(x).join(' '), container.textContent ?? '');
    expect(left.match(/[A-Za-z]{3,}/g) ?? []).toEqual([]);
    expect(screen.getByRole('textbox').getAttribute('placeholder')).not.toMatch(/[A-Za-z]/);
  });
});
