import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const billing = vi.hoisted(() => ({ prices: { chamber: 4000 } as Record<string, number> }));
vi.mock('../../src/lib/cloud/payments', () => ({ billingInfo: async () => ({ prices: billing.prices, payTo: '', terms: {} }) }));
vi.mock('../../src/lib/cloud/referrals', async (orig) => ({
  ...(await orig<typeof import('../../src/lib/cloud/referrals')>()),
  myReferrals: async () => ({ code: 'AB12CD34', joined: 3, paid: 1, months: 0, days: 12 }),
}));

import { ReferCard } from '../../src/app/app/chamber/ReferCard';

beforeEach(() => {
  billing.prices = { chamber: 4000 };
});

describe('ReferCard', () => {
  it('shows a senior their link, a WhatsApp share and what it has earned', async () => {
    render(<ReferCard chamberId="c1" senior />);
    const link = (await screen.findByLabelText('Your referral link')) as HTMLInputElement;
    expect(link.value).toMatch(/\/signup\/\?ref=AB12CD34$/);
    const wa = screen.getByRole('link', { name: /Share on WhatsApp/ });
    const text = decodeURIComponent(wa.getAttribute('href')!.split('text=')[1]);
    expect(text.match(/ref=AB12CD34/g)).toHaveLength(2); // English and Urdu lines both carry the link
    expect(screen.getByText('3 joined with your link · 1 paid · 12 free days earned')).toBeTruthy();
  });

  it('is hidden for juniors and clerks', async () => {
    const { container } = render(<ReferCard chamberId="c1" senior={false} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe('');
  });

  it('is hidden until plans are on sale', async () => {
    billing.prices = {};
    const { container } = render(<ReferCard chamberId="c1" senior />);
    await waitFor(() => expect(container.innerHTML).toBe(''));
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe('');
  });
});
