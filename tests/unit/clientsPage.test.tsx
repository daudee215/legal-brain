import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSamplePractice } from '../fixtures/samplePractice';

const url = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/app/clients/', useSearchParams: () => new URLSearchParams(url.search) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import ClientsPage from '../../src/app/app/clients/page';
import { getDb } from '../../src/lib/store';

const names = () => screen.getAllByRole('button', { name: /^Edit client / }).map((b) => b.getAttribute('aria-label')!.replace('Edit client ', ''));

describe('Clients', () => {
  beforeEach(() => loadSamplePractice());

  it('opened from the search box shows that client only, with a way back to all of them', async () => {
    url.search = 'id=c4';
    render(<ClientsPage />);
    expect(await screen.findByRole('link', { name: 'All clients' })).toHaveAttribute('href', expect.stringMatching(/^\/app\/clients\/?$/));
    expect(names()).toEqual([getDb().clients.find((c) => c.id === 'c4')!.name]);
    expect(screen.queryByRole('textbox', { name: 'Search clients' })).toBeNull();
  });

  it('shows everyone otherwise', async () => {
    url.search = '';
    render(<ClientsPage />);
    expect(await screen.findByRole('textbox', { name: 'Search clients' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All clients' })).toBeNull();
    expect(names()).toHaveLength(getDb().clients.length);
  });

  it('says so when that client is no longer there', async () => {
    url.search = 'id=gone';
    render(<ClientsPage />);
    expect(await screen.findByText('No matching clients')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All clients' })).toBeInTheDocument();
  });
});
