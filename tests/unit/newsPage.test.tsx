import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import NewsPage from '../../src/app/app/news/page';
import type { AppNotification } from '../../src/types';

const world = vi.hoisted(() => ({ notifications: [] as AppNotification[], params: new URLSearchParams('tab=notifications') }));
vi.mock('../../src/lib/repo', () => ({ snapshot: async () => ({ notifications: world.notifications }) }));
vi.mock('next/navigation', () => ({ usePathname: () => '/app/news/', useSearchParams: () => world.params }));

describe('News & Notifications', () => {
  it('has no Notifications tab while there are none, even when a link asks for it', async () => {
    render(<NewsPage />);
    expect(await screen.findByText('Legal news is coming soon.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/Your notifications/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Set them up in Account' })).toBeInTheDocument();
  });

  it('shows them in their tab when a practice has some', async () => {
    world.notifications = [{ id: 'n1', kind: 'hearing', title: 'Hearing tomorrow', date: '2026-12-28T09:00:00', read: false }];
    render(<NewsPage />);
    expect(await screen.findByText('Hearing tomorrow')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'News' }));
    expect(screen.getByText('Legal news is coming soon.')).toBeInTheDocument();
  });
});
