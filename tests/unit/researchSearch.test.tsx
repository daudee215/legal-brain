import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const smart = vi.hoisted(() => ({ hits: [] as { id: string; score: number }[] }));
vi.mock('../../src/components/search/SmartSearch', () => ({
  MeaningBadge: () => null,
  useSmartCached: () => true,
  useSmartHits: (_set: string, _q: string, _mode: string, k = 150) => ({ hits: smart.hits.slice(0, k), searching: false }),
}));

let files: Record<string, unknown>;
beforeEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  files = {};
  vi.stubGlobal('fetch', (url: string) => Promise.resolve(url in files ? new Response(JSON.stringify(files[url])) : new Response('', { status: 404 })));
});
afterEach(() => vi.unstubAllGlobals());

describe('Most cited: a citation that is not in the list', () => {
  beforeEach(() => {
    files['/caselaw/precedents.json'] = {
      v: 1, m: { generatedAt: '2026-12-10', judgments: 100, minCount: 2 }, j: ['lhc-5', 'pcl-7'],
      p: [{ c: 'PLD 2006 SC 789', t: 'Rashid v. State', n: 9, i: [0, 1] }],
    };
    files['/caselaw/lhc/index.json'] = [{ id: 'lhc-5', courtId: 'lhc', title: 'Citing v. Case', caseNo: '', date: '2020-01-01', dateKnown: true }];
  });
  const open = async (q: string) => {
    window.history.replaceState(null, '', `/app/precedents/?tab=cited&q=${encodeURIComponent(q)}`);
    const { CitedView } = await import('../../src/app/app/precedents/CitedView');
    render(<CitedView bank={[]} />);
  };

  it('says so, above the ones that only look similar', async () => {
    await open('PLD 2006 SC 78');
    expect(await screen.findByText(/PLD 2006 SC 78 is not in this list/)).toHaveTextContent('only look similar');
    expect(screen.getByText('PLD 2006 SC 789')).toBeInTheDocument();
  });

  it('shows no such note for a citation that is in the list, and names the citing cases from the lists that load', async () => {
    await open('PLD 2006 SC 789');
    expect(await screen.findByText('PLD 2006 SC 789')).toBeInTheDocument();
    expect(screen.queryByText(/is not in this list/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(await screen.findByText('Citing v. Case')).toBeInTheDocument(); // the Pakistan Case Law list failed
  });
});

describe('Laws: smart search inside one province', () => {
  it('finds a Punjab law ranked behind 200 laws of other provinces, and keeps every word match', async () => {
    const law = (id: string, title: string) => ({ id, title, url: 'https://example.test/x', kind: 'Act' });
    files['/statutes/meta.json'] = { generatedAt: '', sources: [{ id: 'federal', province: 'Federal', name: 'F', site: 'https://f.example.test/', status: 'ok', count: 300 }, { id: 'punjab', province: 'Punjab', name: 'P', site: 'https://p.example.test/', status: 'ok', count: 81 }] };
    files['/statutes/federal.json'] = Array.from({ length: 300 }, (_, n) => law(`f-${n}`, `Federal ${n}`));
    files['/statutes/punjab.json'] = [law('p-0', 'The Punjab Letting of Houses Act'), ...Array.from({ length: 80 }, (_, n) => law(`p-r${n}`, `Rent Rules ${n}`))];
    smart.hits = [...Array.from({ length: 300 }, (_, n) => ({ id: `f-${n}`, score: 1 - n / 1000 })), { id: 'p-0', score: 0.3 }];
    const { OfficialIndex } = await import('../../src/components/laws/OfficialIndex');
    render(<OfficialIndex query="rent" jurisdiction="Punjab" smart />);
    expect(await screen.findByText('The Punjab Letting of Houses Act')).toBeInTheDocument();
    const section = screen.getByRole('region');
    for (let more; (more = within(section).queryByRole('button', { name: /more/i })); ) fireEvent.click(more);
    await waitFor(() => expect(within(section).getAllByText(/^Rent Rules/)).toHaveLength(80));
  });
});
