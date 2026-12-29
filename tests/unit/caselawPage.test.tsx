import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OfficialJudgment } from '../../src/lib/caselaw';

vi.mock('next/navigation', () => ({ usePathname: () => '/app/case-law/', useRouter: () => ({ replace: () => {}, push: () => {} }) }));
const smart = vi.hoisted(() => ({ hits: [] as { id: string; score: number }[], k: [] as number[] }));
vi.mock('../../src/components/search/SmartSearch', () => ({
  MeaningBadge: () => null,
  SmartSearchToggle: () => null,
  useSmartPref: () => [true, () => {}],
  useSmartCached: () => true,
  useSmartHits: (_set: string, _q: string, _mode: string, k = 150) => {
    smart.k.push(k);
    return { hits: smart.hits.length ? smart.hits.slice(0, k) : null, searching: false };
  },
}));

const row = (id: string, courtId: string, title: string, more: Partial<OfficialJudgment> = {}) =>
  ({ id, courtId, title, caseNo: `W.P. ${id}`, date: '2020-01-01', dateKnown: true, summary: '', tags: [], judges: [], statutesCited: [], source: '', file: 'a.pdf', ...more }) as OfficialJudgment;

type Answer = OfficialJudgment[] | 'fail' | 'wait';
let lists: Record<string, Answer>;
let waiting: Record<string, (rows: OfficialJudgment[]) => void>;
let asked: string[];

beforeEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/app/case-law/');
  smart.hits = [];
  smart.k = [];
  waiting = {};
  asked = [];
  lists = {
    pakistancaselaw: [],
    sc: [row('sc-1', 'sc', 'Akbar v. State')],
    shc: [row('shc-1', 'shc', 'Bilal v. Karachi Port Trust')],
    lhc: [row('lhc-1', 'lhc', 'Chaudhry v. Punjab')],
    ihc: [],
    phc: [],
    gbsac: [],
  };
  vi.stubGlobal('fetch', (url: string) => {
    const list = /^\/caselaw\/(\w+)\/index\.json$/.exec(url)?.[1];
    if (!list) return Promise.resolve(new Response('', { status: 404 }));
    asked.push(list);
    const a = lists[list];
    if (a === 'fail') return Promise.reject(new TypeError('Failed to fetch'));
    if (a === 'wait') return new Promise((resolve) => (waiting[list] = (rows) => resolve(new Response(JSON.stringify(rows)))));
    return Promise.resolve(new Response(JSON.stringify(a)));
  });
});
afterEach(() => vi.unstubAllGlobals());

async function open(query = '') {
  window.history.replaceState(null, '', `/app/case-law/${query}`);
  const { default: CaseLawPage } = await import('../../src/app/app/case-law/page');
  return render(<CaseLawPage />);
}
const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });
const chosen = (name: string) => select(name).selectedOptions[0]?.textContent;

describe('Case Law: each court list on its own', () => {
  it('shows the courts that answered while a slow one is still on its way', async () => {
    lists.lhc = 'wait';
    await open();
    expect(await screen.findByText('Akbar v. State')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/Still loading: Lahore High Court/)).toBeInTheDocument());
    expect(screen.queryByText('Chaudhry v. Punjab')).toBeNull();

    await act(async () => waiting.lhc([row('lhc-1', 'lhc', 'Chaudhry v. Punjab')]));
    expect(await screen.findByText('Chaudhry v. Punjab')).toBeInTheDocument();
    expect(screen.queryByText(/Still loading/)).toBeNull();
  });

  it('one court that fails is named, and "Try again" asks for that court only', async () => {
    lists.shc = 'fail';
    await open();
    expect(await screen.findByText('Akbar v. State')).toBeInTheDocument();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Sindh High Court');

    asked = [];
    lists.shc = [row('shc-1', 'shc', 'Bilal v. Karachi Port Trust')];
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Bilal v. Karachi Port Trust')).toBeInTheDocument();
    expect(asked).toEqual(['shc']);
  });

  it('does not say "no judgments match" while a court that may hold the match is still loading', async () => {
    lists.lhc = 'wait';
    await open('?q=chaudhry');
    await waitFor(() => expect(asked).toContain('gbsac'));
    expect(screen.queryByText('No judgments match')).toBeNull();
    await act(async () => waiting.lhc([row('lhc-1', 'lhc', 'Chaudhry v. Punjab')]));
    expect(await screen.findByText('Chaudhry v. Punjab')).toBeInTheDocument();
  });
});

describe('Case Law: filters', () => {
  it('a filter kept from another court still shows its name in the box', async () => {
    lists.sc = [1, 2, 3].map((n) => row(`sc-${n}`, 'sc', `Akbar ${n} v. State`, { tags: ['Bail'], outcome: 'Allowed', date: '1999-01-01' }));
    await open();
    await screen.findByText('Akbar 1 v. State');
    fireEvent.change(select('Subject'), { target: { value: 'Bail' } });
    fireEvent.click(screen.getByRole('tab', { name: /^Sindh/ }));
    await waitFor(() => expect(screen.getByText('No judgments match')).toBeInTheDocument());
    expect(select('Subject').value).toBe('Bail');
    expect(chosen('Subject')).toMatch(/Bail/);
  });

  it('says where a result was read from, in words a phone shows too', async () => {
    lists.sc = [row('sc-1', 'sc', 'Akbar v. State', { outcome: 'Dismissed' })];
    await open();
    await screen.findByText('Akbar v. State');
    expect(screen.getByText(/^Result:/)).toHaveTextContent('Result: Dismissed · Read from the judgment’s last paragraph. Check the order itself');
  });

  it('says how many judgments smart search does not cover yet', async () => {
    const plain = fetch;
    let count = 2;
    vi.stubGlobal('fetch', (url: string) => (url === '/search/meta.json' ? Promise.resolve(new Response(JSON.stringify({ sets: { caselaw: { count, bytes: 1 } } }))) : plain(url)));
    const page = await open();
    expect(await screen.findByText(/does not cover 1 recently added/)).toBeInTheDocument();
    page.unmount();
    vi.resetModules();
    count = 3;
    await open();
    expect(await screen.findByText('Akbar v. State')).toBeInTheDocument();
    expect(screen.queryByText(/recently added judgments/)).toBeNull();
  });

  it('smart search applies the court before it cuts the list, and keeps every word match', async () => {
    const others = Array.from({ length: 200 }, (_, n) => row(`lhc-${n}`, 'lhc', `Lahore ${n} v. State`));
    const words = Array.from({ length: 60 }, (_, n) => row(`sc-9${n}`, 'sc', `Custody ${n} v. Mother`));
    lists.lhc = others;
    lists.sc = [row('sc-1', 'sc', 'Guardian Judge v. Father'), ...words];
    smart.hits = [...others.map((j, i) => ({ id: j.id, score: 1 - i / 1000 })), { id: 'sc-1', score: 0.5 }];
    await open('?q=custody&source=sc');
    expect(await screen.findByText('Guardian Judge v. Father')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('61 judgments')).toBeInTheDocument());
  });
});
