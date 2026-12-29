import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rowOf = (id: string, title: string) => ({ id, courtId: 'lhc', title, caseNo: 'W.P. 1/2020', date: '2020-01-01', dateKnown: true, summary: '', tags: [], judges: ['A J'], statutesCited: [], source: 'https://example.test', file: 'a.pdf' });
const textOf = (id: string, body: string[]) => ({ id, header: ['LAHORE HIGH COURT', 'Aslam versus Bashir'], body });

let answers: Record<string, () => Promise<Response>>;
let asked: string[];
const json = (x: unknown) => () => Promise.resolve(new Response(JSON.stringify(x)));
const never = () => new Promise<Response>(() => {});

beforeEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  asked = [];
  answers = {
    '/caselaw/lhc/index.json': json([rowOf('lhc-1', 'Aslam v. Bashir'), rowOf('lhc-2', 'Dawood v. Ehsan')]),
    '/caselaw/lhc/lhc-1.json': json(textOf('lhc-1', ['Reliance is placed on 2015 SCMR 456, PLD 1999 SC 1 and 2001 YLR 7.'])),
    '/caselaw/lhc/lhc-2.json': json(textOf('lhc-2', ['A different judgment.'])),
    '/caselaw/precedents.json': json({ v: 1, m: { generatedAt: '2026-12-10', judgments: 100, minCount: 2 }, j: [], p: [{ c: '2015 SCMR 456', n: 9, i: [] }, { c: '2001 YLR 7', n: 3, i: [], h: 'lhc-2' }] }),
    '/caselaw/case-links.json': json({ v: 1, l: {} }),
  };
  for (const c of ['pakistancaselaw', 'sc', 'shc', 'ihc', 'phc', 'gbsac']) answers[`/caselaw/${c}/index.json`] = json([]);
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return (answers[url] ?? (() => Promise.resolve(new Response('', { status: 404 }))))();
  });
});
const signedIn = window as unknown as { __lbE2ECloud?: unknown };
afterEach(() => {
  vi.unstubAllGlobals();
  delete signedIn.__lbE2ECloud;
});

let Page: ComponentType;
const at = (query: string) => (
  <SearchParamsContext.Provider value={new URLSearchParams(query)}>
    <Page />
  </SearchParamsContext.Provider>
);
async function open(query: string) {
  window.history.replaceState(null, '', `/app/case-law/read/?${query}`);
  Page = (await import('../../src/app/app/case-law/read/page')).default;
  return render(at(query));
}

describe('reading one judgment', () => {
  it('shows the text before the list with its name arrives, and asks for no other court', async () => {
    let arrive = (_: Response) => {};
    answers['/caselaw/lhc/index.json'] = () => new Promise((r) => (arrive = r));
    await open('id=lhc-1');
    expect(await screen.findByText(/Reliance is placed on/)).toBeInTheDocument();
    expect(screen.getByText('Loading the case name and details…')).toBeInTheDocument();
    await act(async () => arrive(new Response(JSON.stringify([rowOf('lhc-1', 'Aslam v. Bashir')]))));
    expect(await screen.findByRole('heading', { level: 1, name: 'Aslam v. Bashir' })).toBeInTheDocument();
    expect(new Set(asked.filter((u) => u.endsWith('/index.json')))).toEqual(new Set(['/caselaw/lhc/index.json']));
  });

  it.each([
    [0, false],
    [900, true],
  ])('the court heading closes when the name arrives, unless that would move the text being read (scrolled by %i)', async (scrolled, open_) => {
    let arrive = (_: Response) => {};
    answers['/caselaw/lhc/index.json'] = () => new Promise((r) => (arrive = r));
    const { container } = await open('id=lhc-1');
    await screen.findByText(/Reliance is placed on/);
    expect(container.querySelector('details')!.open).toBe(true);
    vi.stubGlobal('scrollY', scrolled);
    await act(async () => arrive(new Response(JSON.stringify([rowOf('lhc-1', 'Aslam v. Bashir')]))));
    expect(await screen.findByRole('heading', { level: 1, name: 'Aslam v. Bashir' })).toBeInTheDocument();
    expect(container.querySelector('details')!.open).toBe(open_);
  });

  it('keeps the text on the page when the list fails, and "Try again" brings the name', async () => {
    const good = answers['/caselaw/lhc/index.json'];
    answers['/caselaw/lhc/index.json'] = () => Promise.reject(new TypeError('Failed to fetch'));
    await open('id=lhc-1');
    expect(await screen.findByText(/Couldn’t load the case name/)).toBeInTheDocument();
    expect(screen.getByText(/Reliance is placed on/)).toBeInTheDocument();
    answers['/caselaw/lhc/index.json'] = good;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Aslam v. Bashir' })).toBeInTheDocument();
  });

  it('a judgment that cannot be unlocked still has the way to the court’s own copy; one that only needs a sign-in asks for that', async () => {
    answers['/caselaw/lhc/lhc-1.json'] = json({ lock: 2, iv: 'x', ct: 'y' });
    const page = await open('id=lhc-1');
    expect(await screen.findByText('Sign in to read this judgment')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Original on/ })).toBeNull();
    page.unmount();
    vi.resetModules();
    signedIn.__lbE2ECloud = { userId: 'u1', email: 'a@b.pk', chamber: { id: 'c1', name: 'C' }, members: [] };
    await open('id=lhc-1'); // the key's address answers "not found"
    expect(await screen.findByText('Can’t open this judgment right now')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Original on the Lahore High Court website' })).toHaveAttribute('href', 'https://example.test');
    expect(screen.getByRole('link', { name: 'All judgments' })).toBeInTheDocument();
  });

  it('shows how the result was read and what was redacted, and speaks Urdu', async () => {
    const said = { ...rowOf('lhc-1', 'Aslam v. Bashir'), outcome: 'Dismissed', redacted: true };
    answers['/caselaw/lhc/index.json'] = json([said]);
    const page = await open('id=lhc-1');
    expect(await screen.findByText(/Read from the judgment’s last paragraph/)).toBeInTheDocument();
    expect(screen.getByText('Personal contact, identity card and passport numbers have been redacted.')).toBeInTheDocument();
    page.unmount();
    vi.resetModules();
    window.localStorage.setItem('lb.lang', 'ur');
    Page = (await import('../../src/app/app/case-law/read/page')).default;
    const { LanguageProvider } = await import('../../src/lib/i18n');
    render(<LanguageProvider>{at('id=lhc-1')}</LanguageProvider>);
    expect((await screen.findByRole('link', { name: 'تمام فیصلے' })).querySelector('svg')).toHaveClass('rtl:rotate-180');
    expect(await screen.findByText(/پاسپورٹ نمبر حذف/)).toBeInTheDocument();
  });

  it('a link to another judgment opens that judgment', async () => {
    const { rerender } = await open('id=lhc-1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Aslam v. Bashir' })).toBeInTheDocument();
    window.history.replaceState(null, '', '/app/case-law/read/?id=lhc-2');
    rerender(at('id=lhc-2'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Dawood v. Ehsan' })).toBeInTheDocument();
    expect(screen.getByText('A different judgment.')).toBeInTheDocument();
    expect(screen.queryByText(/Reliance is placed on/)).toBeNull();
  });

  it('prints the name and the whole judgment, with the court heading opened for the paper', async () => {
    const { container } = await open('id=lhc-1');
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Aslam v. Bashir' });
    const areas = container.querySelectorAll('.print-area');
    expect(areas).toHaveLength(1);
    expect(areas[0]).toContainElement(h1);
    expect(areas[0]).toContainElement(screen.getByText(/Reliance is placed on/));
    // the dark theme's pale ink would not show on white paper: the page's own ink colours are the light theme's
    expect(areas[0]).toHaveClass('print:text-ink', 'print:[--ink:#3a2a1d]', 'print:[--ink-soft:#6b5a4a]', 'print:[--paper:#ffffff]');
    const heading = container.querySelector('details')!;
    expect(heading.open).toBe(false);
    window.dispatchEvent(new Event('beforeprint'));
    expect(heading.open).toBe(true);
    window.dispatchEvent(new Event('afterprint'));
    expect(heading.open).toBe(false);
  });

  it('links a cited case to our copy or to Most cited, and leaves one that is in neither as plain text', async () => {
    await open('id=lhc-1');
    const p = (await screen.findByText(/Reliance is placed on/)).closest('p')!;
    await waitFor(() => expect(p.querySelectorAll('a')).toHaveLength(2));
    const [listed, ours] = p.querySelectorAll('a');
    expect(listed).toHaveTextContent('2015 SCMR 456');
    expect(listed.getAttribute('href')).toMatch(/^\/app\/precedents\/?\?tab=cited&q=2015/);
    expect(listed).toHaveAttribute('title', 'Find 2015 SCMR 456 in the most cited precedents');
    expect(ours).toHaveTextContent('2001 YLR 7');
    expect(ours.getAttribute('href')).toMatch(/^\/app\/case-law\/read\/?\?id=lhc-2/);
    expect(p).toHaveTextContent('PLD 1999 SC 1');
  });
});

describe('a law page', () => {
  it('shows the law without waiting for the lists of judgments', async () => {
    for (const c of ['pakistancaselaw', 'sc', 'shc', 'lhc', 'ihc', 'phc', 'gbsac']) answers[`/caselaw/${c}/index.json`] = never;
    answers['/statutes/meta.json'] = never;
    const { StatuteDetail } = await import('../../src/app/app/laws/[id]/StatuteDetail');
    const { statutes } = await import('../../src/data/library');
    render(<StatuteDetail id={statutes[0].id} />);
    expect(await screen.findByRole('heading', { level: 1, name: new RegExp(statutes[0].title.slice(0, 12)) })).toBeInTheDocument();
  });
});
