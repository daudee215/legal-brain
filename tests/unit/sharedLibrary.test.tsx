import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SharedLibrary } from '../../src/components/library/SharedLibrary';
import { DICT } from '../../src/lib/i18n-dict';
import { SUPPORT_EMAIL } from '../../src/lib/legal';
import { filterShared, SHARED_CATEGORIES, SHARED_LIBRARY, usedCategories } from '../../src/lib/sharedLibrary';

/** Hosts we accept as an official or public-domain source. */
const OFFICIAL = ['pakistancode.gov.pk', 'www.na.gov.pk', 'ljcp.gov.pk', 'archive.org'];

describe('shared library catalogue', () => {
  it('has unique ids and a title, issuer, licence, basis and source for every entry', () => {
    const ids = SHARED_LIBRARY.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of SHARED_LIBRARY) {
      expect(e.title.trim(), e.id).not.toBe('');
      expect(e.issuer.trim(), e.id).not.toBe('');
      expect(e.basis.trim(), e.id).not.toBe('');
      expect(SHARED_CATEGORIES).toContain(e.category);
      expect(e.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (e.year !== undefined) expect(e.year).toBeGreaterThan(1800);
    }
  });

  it('links only to official https sources', () => {
    for (const e of SHARED_LIBRARY) {
      for (const href of [e.sourceUrl, ...(e.pdf && !e.pdf.hosted ? [e.pdf.href] : [])]) {
        const u = new URL(href);
        expect(u.protocol, href).toBe('https:');
        expect(OFFICIAL, href).toContain(u.hostname);
      }
    }
  });

  it('hosts a PDF itself only when the licence allows redistribution, and only under /library/', () => {
    for (const e of SHARED_LIBRARY.filter((x) => x.pdf?.hosted)) {
      expect(['publicDomain', 'open'], e.id).toContain(e.licence.kind);
      expect(e.pdf!.href, e.id).toMatch(/^\/library\/[\w.-]+\.pdf$/);
    }
  });

  it('never lists law reports or commercial publishers', () => {
    for (const e of SHARED_LIBRARY) expect(`${e.title} ${e.issuer}`, e.id).not.toMatch(/\b(PLD|SCMR|YLR|CLC|MLD|PCrLJ|PLC|PTD|CLD)\b|Mansoor|Lahore Law Times/);
  });

  it('marks public-domain books as historical and government material as government publications', () => {
    for (const e of SHARED_LIBRARY) {
      if (e.category === 'publicDomain') {
        expect(e.licence.kind).toBe('publicDomain');
        expect(e.historical).toBe(true);
        expect(e.year!).toBeLessThan(1930);
      }
      if (['acts', 'gazette', 'commission'].includes(e.category)) expect(e.licence.kind).toBe('government');
    }
  });

  it('has an English and Urdu label for every category', () => {
    const d = DICT as Record<string, { en: string; ur: string }>;
    for (const c of SHARED_CATEGORIES) expect(d[`library.cat.${c}`]?.ur, c).toBeTruthy();
  });

  it('filters by words and by category', () => {
    expect(filterShared(SHARED_LIBRARY, '', '')).toHaveLength(SHARED_LIBRARY.length);
    expect(filterShared(SHARED_LIBRARY, 'penal code', '').map((e) => e.id)).toContain('ppc-1860');
    expect(filterShared(SHARED_LIBRARY, 'PENAL', 'acts').every((e) => e.category === 'acts')).toBe(true);
    expect(filterShared(SHARED_LIBRARY, '', 'commission').every((e) => e.issuer.includes('Law and Justice Commission'))).toBe(true);
    expect(filterShared(SHARED_LIBRARY, 'mulla 1905', '').map((e) => e.id)).toEqual(['mulla-mahomedan-1905']);
    expect(filterShared(SHARED_LIBRARY, 'no such book anywhere', '')).toEqual([]);
    expect(usedCategories(SHARED_LIBRARY)).not.toContain('open');
  });
});

describe('<SharedLibrary />', () => {
  it('shows every entry with links that open in a new tab, and a copyright report link', () => {
    render(<SharedLibrary />);
    expect(screen.getAllByTestId('shared-entry')).toHaveLength(SHARED_LIBRARY.length);
    const report = screen.getByRole('link', { name: 'Report a copyright problem' });
    expect(report.getAttribute('href')).toMatch(new RegExp(`^mailto:${SUPPORT_EMAIL}\\?subject=`));
    const pdf = screen.getByRole('link', { name: /Open PDF: Pakistan Penal Code/ });
    expect(pdf).toHaveAttribute('target', '_blank');
    expect(pdf.getAttribute('rel')).toContain('noopener');
  });

  it('narrows by search and by category chip', () => {
    render(<SharedLibrary />);
    fireEvent.change(screen.getByLabelText('Search the shared library'), { target: { value: 'limitation' } });
    expect(screen.getAllByTestId('shared-entry')).toHaveLength(1);
    expect(screen.getByText('Limitation Act, 1908')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search the shared library'), { target: { value: '' } });
    const chips = screen.getByRole('group', { name: 'Filter by category' });
    fireEvent.click(within(chips).getByRole('button', { name: 'Public-domain books' }));
    const cards = screen.getAllByTestId('shared-entry');
    expect(cards.length).toBe(SHARED_LIBRARY.filter((e) => e.category === 'publicDomain').length);
    for (const c of cards) expect(c).toHaveTextContent('Old edition');
    expect(within(chips).getByRole('button', { name: 'Public-domain books' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByLabelText('Search the shared library'), { target: { value: 'penal code' } });
    expect(screen.getByText('Nothing in the shared library matches')).toBeInTheDocument();
  });
});

describe('robots.txt', () => {
  const robots = readFileSync('public/robots.txt', 'utf8');
  const groups = robots
    .split(/\n\s*\n/)
    .map((g) => g.split('\n').filter((l) => l.trim() && !l.startsWith('#')))
    .filter((g) => g.length);
  const agents = (g: string[]) => g.filter((l) => /^user-agent:/i.test(l)).map((l) => l.split(':')[1].trim());
  const rules = (g: string[]) => g.filter((l) => /^(dis)?allow:/i.test(l)).map((l) => l.replace(/\s+/g, ' ').trim());

  it('shuts AI and scraper bots out of the whole site', () => {
    const bots = groups.find((g) => agents(g).includes('GPTBot'))!;
    for (const b of ['GPTBot', 'CCBot', 'ClaudeBot', 'anthropic-ai', 'Google-Extended', 'Bytespider', 'PerplexityBot', 'Amazonbot']) expect(agents(bots)).toContain(b);
    expect(rules(bots)).toEqual(['Disallow: /']);
  });

  it('lets normal search engines see the public pages but not the app or its data', () => {
    const all = groups.find((g) => agents(g).includes('*'))!;
    for (const p of ['/app/', '/caselaw/']) expect(rules(all)).toContain(`Disallow: ${p}`);
    expect(rules(all)).not.toContain('Disallow: /');
    expect(rules(all)).not.toContain('Disallow: /terms/');
  });
});
