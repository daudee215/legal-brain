import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Payments from '../../src/lib/cloud/payments';

vi.mock('../../src/lib/cloud/payments', async (orig) => ({
  ...(await orig<typeof Payments>()),
  billingInfo: async () => ({ prices: { solo: 1500, chamber: 4000 }, payTo: 'Easypaisa 0300', terms: { '1': 0, '6': 5 } }),
  myPayments: async () => ({
    paidUntil: null,
    payments: [{ id: 1, plan: 'chamber', months: 6, amount: 22800, method: 'bank', reference: '1', status: 'pending', note: '', createdAt: '2026-12-20T10:00:00Z', decidedAt: null }],
  }),
}));

import { PayCard } from '../../src/app/app/chamber/PayCard';
import { PlanCard } from '../../src/app/app/chamber/PlanCard';
import { LanguageProvider } from '../../src/lib/i18n';

/** What an Urdu reader sees apart from names that stay in Latin letters. */
const english = (el: HTMLElement) => (el.textContent ?? '').replace(/Easypaisa 0300|Rs|TID/g, '').match(/[A-Za-z]{2,}/g) ?? [];

beforeEach(() => window.localStorage.setItem('lb.lang', 'ur'));

describe('the plan and payment cards in Urdu', () => {
  it('show no English on the plan card, also when a smaller plan is refused', () => {
    const { container } = render(
      <LanguageProvider initialLang="ur">
        <PlanCard chamberId="c1" plan="chamber" members={3} senior />
      </LanguageProvider>,
    );
    fireEvent.click(screen.getByLabelText(/سولو/));
    expect(screen.getByText(/پہلے 2 کو نکالیں/)).toBeInTheDocument();
    expect(english(container)).toEqual([]);
  });

  it('show no English on the payment card', async () => {
    const { container } = render(
      <LanguageProvider initialLang="ur">
        <PayCard chamberId="c1" plan="chamber" members={3} senior />
      </LanguageProvider>,
    );
    expect(await screen.findByText('جانچ جاری ہے')).toBeInTheDocument();
    expect(container.textContent).toContain('20 دسمبر 2026');
    expect(english(container)).toEqual([]);
  });
});
