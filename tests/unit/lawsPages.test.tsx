import { readFileSync } from 'node:fs';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cancel = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/semantic/client', () => ({ cancelSmartSearch: cancel, smartMeta: async () => null }));
vi.mock('../../src/components/search/SmartSearch', () => ({
  MeaningBadge: () => null,
  SmartSearchToggle: ({ onChange }: { onChange: (on: boolean) => void }) => <button onClick={() => onChange(false)}>switch smart search off</button>,
  useSmartPref: () => [false, () => {}],
  useSmartCached: () => false,
  useSmartHits: () => ({ hits: null, searching: false }),
}));

const never = new Promise<Response>(() => {});
/** what the server answers for each address; anything else is "not found" */
let answers: Record<string, unknown>;
let asked: string[];
beforeEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/app/laws/');
  Element.prototype.scrollIntoView = vi.fn();
  answers = { '/statutes/meta.json': { generatedAt: '', sources: [] } };
  asked = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    const a = answers[url];
    if (a === never) return never;
    return Promise.resolve(a === undefined ? new Response('', { status: 404 }) : new Response(JSON.stringify(a)));
  });
});
afterEach(() => vi.unstubAllGlobals());

const law = (id: string, title: string, sections: [string, string, string][]) => ({
  id,
  title,
  source: 'https://pakistancode.gov.pk/x.pdf',
  fetchedAt: '2026-12-01',
  sections: sections.map(([no, t, text]) => ({ no, title: t, text })),
});
const PPC = law('ppc-1860', 'Pakistan Penal Code, 1860', [
  ['302', 'Punishment of qatl-i-amd', 'Whoever commits qatl-e-amd'],
  ['420', 'Cheating', 'See also section 489-F.'],
  ['489F', 'Dishonestly issuing a cheque', 'Whoever dishonestly issues a cheque'],
]);
const CRPC = law('crpc-1898', 'Code of Criminal Procedure, 1898', [['497', 'When bail may be taken', 'bail in case of a non-bailable offence']]);

describe('Laws: sections inside the key statutes', () => {
  const open = async (query: string, lawIds = ['ppc-1860', 'crpc-1898'], onCount = vi.fn()) => {
    const { SectionHits } = await import('../../src/components/laws/SectionHits');
    return { ...render(<SectionHits query={query} lawIds={lawIds} onCount={onCount} />), onCount };
  };

  it('shows what is found while a slow law is still loading, and says the search is not finished', async () => {
    answers['/statutes/full/crpc-1898.json'] = CRPC;
    answers['/statutes/full/ppc-1860.json'] = never;
    const { onCount } = await open('bail');
    expect(screen.getByRole('status')).toHaveTextContent('Searching inside the laws');
    expect(onCount).toHaveBeenLastCalledWith(null); // not "0 found"
    expect(await screen.findByRole('link', { name: /CrPC S\. 497/ }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Searching inside the laws');
  });

  it('lists equal matches in the usual order of the laws, not in the order their files arrived', async () => {
    let arrive = (_: Response) => {};
    answers['/statutes/full/ppc-1860.json'] = law('ppc-1860', 'Pakistan Penal Code, 1860', [['302', 'Punishment of qatl-i-amd', 'x']]);
    answers['/statutes/full/qso-1984.json'] = law('qso-1984', 'Qanun-e-Shahadat Order, 1984', [['302', 'Another', 'x']]);
    const quick = fetch;
    vi.stubGlobal('fetch', (url: string) => (url.includes('crpc-1898') ? new Promise<Response>((r) => (arrive = r)) : quick(url)));
    await open('302', ['qso-1984', 'ppc-1860', 'crpc-1898']);
    await screen.findByRole('link', { name: /PPC S\. 302/ }, { timeout: 3000 });
    arrive(new Response(JSON.stringify(law('crpc-1898', 'Code of Criminal Procedure, 1898', [['302', 'Commitment', 'x']]))));
    await screen.findByRole('link', { name: /CrPC S\. 302/ }, { timeout: 3000 });
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href')!.split('/')[3].split('#')[0])).toEqual(['crpc-1898', 'ppc-1860', 'qso-1984']);
  });

  it('names a law that could not be loaded, and gets it on "Try again"', async () => {
    answers['/statutes/full/crpc-1898.json'] = CRPC;
    const { onCount } = await open('cheque');
    expect(await screen.findByRole('alert', undefined, { timeout: 3000 })).toHaveTextContent('PPC');
    expect(onCount).toHaveBeenLastCalledWith(null);
    answers['/statutes/full/ppc-1860.json'] = PPC;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /PPC S\. 489F/ }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('downloads only the law that was named, not those passed while typing', async () => {
    answers['/statutes/full/ppc-1860.json'] = PPC;
    const { rerender } = await open('pp');
    const { SectionHits } = await import('../../src/components/laws/SectionHits');
    rerender(<SectionHits query="ppc 489-F" lawIds={['ppc-1860', 'crpc-1898']} />);
    expect(await screen.findByRole('link', { name: /PPC S\. 489F/ }, { timeout: 3000 })).toBeInTheDocument();
    expect(asked).toEqual(['/statutes/full/ppc-1860.json']);
  });

  it.each(['laws', 'case-law'])('turning Smart search off on the %s page stops its download', async (page) => {
    cancel.mockClear();
    const { default: Page } = page === 'laws' ? await import('../../src/app/app/laws/page') : await import('../../src/app/app/case-law/page');
    render(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: 'switch smart search off' }));
    expect(cancel).toHaveBeenCalled();
  });

  it('the ICT filter keeps the federal laws, which apply in Islamabad', async () => {
    const { default: LawsPage } = await import('../../src/app/app/laws/page');
    render(<LawsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'ICT' }));
    expect(screen.getByRole('link', { name: /Pakistan Penal Code/ })).toBeInTheDocument();
    expect(screen.queryByText('No key statute matches by name')).toBeNull();
  });
});

describe('Laws: the official lists', () => {
  const meta = (over = {}) => ({
    generatedAt: '',
    sources: [
      { id: 'pakistan-code', province: 'Federal', name: 'Pakistan Code', site: 'https://f.example.test/', status: 'ok', count: 1, ...over },
      { id: 'punjab-code', province: 'Punjab', name: 'Punjab Code', site: 'https://p.example.test/', status: 'ok', count: 1 },
    ],
  });
  const row = (id: string, title: string) => [{ id, title, year: 1950, url: 'https://example.test/x', kind: 'Act' }];
  const open = async (query = '') => {
    const { OfficialIndex } = await import('../../src/components/laws/OfficialIndex');
    render(<OfficialIndex query={query} jurisdiction="" />);
  };

  it('says which list could not be loaded, and gets it on "Try again"', async () => {
    answers['/statutes/meta.json'] = meta();
    answers['/statutes/punjab-code.json'] = row('p1', 'The Punjab Test Act');
    await open();
    expect(await screen.findByText('The Punjab Test Act')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Pakistan Code');
    expect(within(screen.getByRole('list', { name: 'Official sources' })).queryByText(/Pakistan Code: 1 laws/)).toBeNull();
    answers['/statutes/pakistan-code.json'] = row('f1', 'The Federal Test Act');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('The Federal Test Act')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(asked.filter((u) => u === '/statutes/punjab-code.json')).toHaveLength(1);
  });

  it('offers "Try again" when nothing could be loaded', async () => {
    delete answers['/statutes/meta.json'];
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    answers['/statutes/meta.json'] = { generatedAt: '', sources: [] };
    await waitFor(() => expect(asked.filter((u) => u === '/statutes/meta.json')).toHaveLength(2));
  });

  it('an Urdu search does not list every law', async () => {
    answers['/statutes/meta.json'] = meta();
    answers['/statutes/pakistan-code.json'] = row('f1', 'The Federal Test Act');
    answers['/statutes/punjab-code.json'] = row('p1', 'The Punjab Test Act');
    await open('ضمانت');
    expect(await screen.findByText('No laws on the official codes match')).toBeInTheDocument();
    expect(screen.queryByText('The Federal Test Act')).toBeNull();
  });
});

describe('one law', () => {
  const open = async (id = 'ppc-1860') => {
    const { StatuteDetail } = await import('../../src/app/app/laws/[id]/StatuteDetail');
    return render(<StatuteDetail id={id} />);
  };

  it('says the text could not be loaded, and gets it on "Try again"', async () => {
    await open();
    expect(await screen.findByRole('alert')).toHaveTextContent('The text of this law could not be loaded');
    answers['/statutes/full/ppc-1860.json'] = PPC;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Full official text/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens the section a link names, however it is written, and finds one typed as "489-F"', async () => {
    answers['/statutes/full/ppc-1860.json'] = PPC;
    window.history.replaceState(null, '', '/app/laws/ppc-1860/#s-489-F');
    const { container } = await open();
    await screen.findByText(/Full official text/);
    await waitFor(() => expect(container.querySelector('details[open]')).toHaveAttribute('id', 's-489F'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '489-F' } });
    expect([...container.querySelectorAll('details')].map((d) => d.id)).toEqual(['s-489F', 's-420']); // the section, then the text that mentions it
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Section 302(b)' } });
    expect([...container.querySelectorAll('details')].map((d) => d.id)).toEqual(['s-302']);
  });

  it('says that the income tax schedules may still show older wording, in Urdu too', async () => {
    answers['/statutes/full/ppc-1860.json'] = PPC;
    answers['/statutes/full/income-tax-2001.json'] = law('income-tax-2001', 'Income Tax Ordinance, 2001', [['114', 'Return of income', 'x']]);
    const page = await open();
    expect((await screen.findByText(/Full official text/)).closest('p')).toHaveTextContent('Amendment footnotes are left out; check the official PDF');
    page.unmount();
    window.localStorage.setItem('lb.lang', 'ur');
    const { StatuteDetail } = await import('../../src/app/app/laws/[id]/StatuteDetail');
    const { LanguageProvider } = await import('../../src/lib/i18n');
    render(
      <LanguageProvider>
        <StatuteDetail id="income-tax-2001" />
      </LanguageProvider>,
    );
    expect((await screen.findByText(/Full official text/)).closest('p')).toHaveTextContent('the schedules may still show some older wording. Check the official PDF');
    expect(screen.getByText(/شیڈولز میں کچھ پرانے الفاظ/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'تمام قوانین' }).querySelector('svg')).toHaveClass('rtl:rotate-180');
  });

  it('names the official code its text came from', async () => {
    const { codeName } = await import('../../src/components/laws/FullStatute');
    const { FULL_TEXT_IDS } = await import('../../src/lib/keySections');
    const names = { 'punjabcode.punjab.gov.pk': 'Punjab Code', 'sindhlaws.gov.pk': 'Sindh Code', 'kpcode.kp.gov.pk': 'Khyber Pakhtunkhwa Code', 'pakistancode.gov.pk': 'Pakistan Code' };
    for (const id of FULL_TEXT_IDS) {
      const { source } = JSON.parse(readFileSync(`public/statutes/full/${id}.json`, 'utf8')) as { source: string };
      expect(codeName(source), id).toBe(names[new URL(source).hostname as keyof typeof names]);
    }
  });
});
