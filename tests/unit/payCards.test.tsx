/** The plan, payment and operator cards when the server answers, fails, or has no payments yet. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Client from '../../src/lib/cloud/client';

type Answer = { data: unknown; error: { message: string; code?: string } | null };
const srv = vi.hoisted(() => ({ rpc: {} as Record<string, (args: Record<string, unknown>) => unknown>, asked: [] as { fn: string; args: Record<string, unknown> }[] }));
vi.mock('../../src/lib/cloud/client', async (orig) => ({
  ...(await orig<typeof Client>()),
  supabase: () => ({
    rpc: async (fn: string, args: Record<string, unknown> = {}): Promise<Answer> => {
      srv.asked.push({ fn, args });
      const f = srv.rpc[fn];
      if (!f) return { data: null, error: { message: `Could not find the function public.${fn}`, code: 'PGRST202' } };
      try {
        return { data: f(args), error: null };
      } catch (e) {
        return { data: null, error: { message: (e as Error).message, code: '' } };
      }
    },
  }),
}));

import { PayCard } from '../../src/app/app/chamber/PayCard';
import { PlanCard } from '../../src/app/app/chamber/PlanCard';
import { AdminFeedbackCard } from '../../src/components/admin/AdminFeedbackCard';
import { AdminPaymentsCard } from '../../src/components/admin/AdminPaymentsCard';
import { billingInfo, myPayments } from '../../src/lib/cloud/payments';

const down = () => {
  throw new Error('TypeError: Failed to fetch');
};
const BILLING = { prices: { solo: 1500, chamber: 4000, firm: 9000 }, payTo: 'Easypaisa 0300', terms: { '1': 0, '6': 5 } };
const payment = (o: Record<string, unknown> = {}) => ({
  id: 7, plan: 'chamber', months: 6, amount: 22800, method: 'easypaisa', reference: '012345', status: 'pending', note: '', createdAt: '2026-12-20T10:00:00Z', decidedAt: null,
  chamberId: 'c1', chamber: 'Khan Law', currentPlan: 'chamber', paidUntil: null, payer: 'Sana', email: 's@example.com', ...o,
});
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

beforeEach(() => {
  srv.asked = [];
  srv.rpc = {
    billing_info: () => BILLING,
    my_payments: () => ({ paidUntil: null, payments: [] }),
    submit_payment: () => 1,
    admin_payments: () => [payment()],
    admin_decide_payment: () => ({}),
    admin_set_billing: () => null,
  };
});

describe('asking the server about payments', () => {
  it('"not set up" is only what a server without the functions says; any other failure is an error', async () => {
    srv.rpc = {};
    expect(await billingInfo()).toBeNull();
    expect(await myPayments('c1')).toEqual({ paidUntil: null, payments: [] });
    srv.rpc = { billing_info: down, my_payments: down };
    await expect(billingInfo()).rejects.toMatchObject({ message: expect.stringContaining('Failed to fetch') });
    await expect(myPayments('c1')).rejects.toMatchObject({ message: expect.stringContaining('Failed to fetch') });
  });
});

describe('PayCard', () => {
  it('follows the plan when it is changed on the plan card', async () => {
    const { rerender } = render(<PayCard chamberId="c1" plan="chamber" members={3} senior />);
    expect(await screen.findByRole('button', { name: /^Chamber/, pressed: true })).toBeInTheDocument();
    rerender(<PayCard chamberId="c1" plan="firm" members={3} senior />);
    expect(screen.getByRole('button', { name: /^Firm/, pressed: true })).toBeInTheDocument();
    expect(screen.queryByText(/moves you down/)).toBeNull();
  });

  it('says so when the plan being paid for is smaller than the one they are on', async () => {
    render(<PayCard chamberId="c1" plan="firm" members={2} senior />);
    fireEvent.click(await screen.findByRole('button', { name: /^Chamber/ }));
    expect(screen.getByText('You are on Firm now. Paying for Chamber moves you down to it.')).toBeInTheDocument();
  });

  it('says that time already paid for moves to the plan being chosen', async () => {
    srv.rpc.my_payments = () => ({ paidUntil: '2030-01-01T00:00:00Z', payments: [payment({ status: 'refunded' })] });
    render(<PayCard chamberId="c1" plan="chamber" members={2} senior />);
    expect(await screen.findByText('refunded')).toBeInTheDocument();
    const moves = () => screen.queryByText('Your remaining paid time will move to the new plan.');
    expect(moves()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Firm/ }));
    expect(moves()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Solo/ })); // too small for two people: it cannot be bought anyway
    expect(moves()).toBeNull();
  });

  it('does not ask for money when it could not load what was already paid', async () => {
    srv.rpc.my_payments = down;
    render(<PayCard chamberId="c1" plan="chamber" members={2} senior />);
    expect(await screen.findByText(/Could not load your payments/)).toBeInTheDocument();
    expect(screen.queryByText(/Pay by Easypaisa/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'I have paid' })).toBeNull();

    srv.rpc.my_payments = () => ({ paidUntil: '2030-01-01T00:00:00Z', payments: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Paid until 1 Jan 2030/)).toBeInTheDocument();
    expect(screen.queryByText(/Could not load your payments/)).toBeNull();
  });

  it('keeps the card and the thank-you when only the refresh after sending fails', async () => {
    render(<PayCard chamberId="c1" plan="chamber" members={2} senior />);
    fireEvent.change(await screen.findByLabelText(/Transaction ID/), { target: { value: '99887766' } });
    srv.rpc.billing_info = down;
    srv.rpc.my_payments = down;
    fireEvent.click(screen.getByRole('button', { name: 'I have paid' }));
    expect(await screen.findByText(/Thank you. We will check the payment/)).toBeInTheDocument();
    await settle();
    expect(screen.getByText('Pay for your plan')).toBeInTheDocument();
    expect(screen.queryByText(/No internet connection/)).toBeNull();
    expect(srv.asked.find((a) => a.fn === 'submit_payment')?.args).toMatchObject({ p_plan: 'chamber', p_reference: '99887766' });
  });
});

describe('PlanCard', () => {
  it('says "free during the preview" only while nothing is on sale', async () => {
    const { unmount } = render(<PlanCard chamberId="c1" plan="chamber" members={2} senior />);
    await settle();
    expect(screen.getByText(/For seniors with juniors/)).toBeInTheDocument();
    expect(screen.queryByText(/free during the preview/)).toBeNull();
    unmount();

    srv.rpc.billing_info = () => ({ prices: {}, payTo: '', terms: {} });
    const second = render(<PlanCard chamberId="c1" plan="chamber" members={2} senior />);
    expect(await screen.findByText(/free during the preview/)).toBeInTheDocument();
    second.unmount();

    srv.rpc.billing_info = down; // not known: say nothing about the price
    render(<PlanCard chamberId="c1" plan="chamber" members={2} senior />);
    await settle();
    expect(screen.queryByText(/free during the preview/)).toBeNull();
  });
});

describe('AdminPaymentsCard', () => {
  const ask = async (name = /^Approve payment/) => {
    fireEvent.click(await screen.findByRole('button', { name }));
    return within(await screen.findByRole('alertdialog'));
  };

  it('asks before approving, with the chamber, the money and what will change', async () => {
    srv.rpc.admin_payments = () => [payment({ paidUntil: '2030-01-31T10:00:00Z', months: 1, currentPlan: 'firm' })];
    render(<AdminPaymentsCard />);
    const box = await ask();
    expect(srv.asked.some((a) => a.fn === 'admin_decide_payment')).toBe(false);
    const text = screen.getByRole('alertdialog').textContent ?? '';
    for (const x of ['Khan Law', 'Rs 22,800', '012345', '28 Feb 2030', 'moves them down from Firm to Chamber']) expect(text).toContain(x);
    fireEvent.click(box.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(srv.asked.find((a) => a.fn === 'admin_decide_payment')?.args).toMatchObject({ p_id: 7, p_approve: true }));
  });

  it('warns about a transaction ID used before, and about paid time that moves to another plan', async () => {
    srv.rpc.admin_payments = () => [
      payment({ currentPlan: 'solo', paidUntil: '2030-01-31T10:00:00Z', chamberGone: false, usedBefore: [{ id: 3, chamber: 'Old Chamber', reference: '01-2345', status: 'rejected', createdAt: '2026-11-02T10:00:00Z' }] }),
    ];
    render(<AdminPaymentsCard />);
    const used = /used before: Old Chamber, 2 Nov 2026, Not accepted/;
    const moves = 'All the time already paid for moves to the new plan.';
    expect(await screen.findByText(used)).toBeInTheDocument();
    expect(screen.getByText(moves)).toBeInTheDocument();
    const box = await ask();
    expect(box.getByText(used)).toBeInTheDocument();
    expect(box.getByText(moves)).toBeInTheDocument();
  });

  it('does not offer to approve a payment of a deleted chamber', async () => {
    srv.rpc.admin_payments = () => [payment({ chamberId: null, currentPlan: null, chamberGone: true, usedBefore: [] })];
    render(<AdminPaymentsCard />);
    expect(await screen.findByText(/This chamber was deleted/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Approve payment/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Reject payment/ })).toBeInTheDocument();
  });

  it('keeps "Approved" and the card when only the refresh fails, and never says payments are not set up', async () => {
    render(<AdminPaymentsCard />);
    const box = await ask();
    srv.rpc.billing_info = down;
    srv.rpc.admin_payments = down;
    fireEvent.click(box.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText(/^Approved: the plan is on/)).toBeInTheDocument();
    await settle();
    expect(screen.getByText(/^Approved: the plan is on/)).toBeInTheDocument();
    expect(screen.queryByText(/payments.sql/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Approve payment/ })).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(/Could not load the payments/);
  });

  it('tells the operator, not the lawyer, what to do when the team is too big for the plan paid for', async () => {
    srv.rpc.admin_decide_payment = () => {
      throw new Error('too many members for the chamber plan');
    };
    render(<AdminPaymentsCard />);
    fireEvent.click((await ask()).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/more people than the Chamber plan allows/);
  });

  it('keeps unsaved prices and account details when the list is reloaded', async () => {
    render(<AdminPaymentsCard />);
    const payTo = await screen.findByLabelText(/Where lawyers pay/);
    fireEvent.change(payTo, { target: { value: 'New bank, new IBAN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    await settle();
    expect(payTo).toHaveValue('New bank, new IBAN');
    fireEvent.click((await ask()).getByRole('button', { name: 'Approve' }));
    await screen.findByText(/^Approved: the plan is on/);
    await settle();
    expect(screen.getByLabelText(/Where lawyers pay/)).toHaveValue('New bank, new IBAN');
  });

  it('offers to undo an approval once the server can do it, and asks first', async () => {
    srv.rpc.admin_payments = () => [payment({ status: 'approved', decidedAt: '2026-12-21T10:00:00Z' })];
    const { unmount } = render(<AdminPaymentsCard />);
    await screen.findByText(/012345/);
    expect(screen.queryByRole('button', { name: /^Undo payment/ })).toBeNull(); // today's server
    unmount();

    srv.rpc.admin_payments = () => [payment({ status: 'approved', decidedAt: '2026-12-21T10:00:00Z', refundedAt: null })];
    srv.rpc.admin_refund_payment = () => ({ id: 7, paidUntil: null, plan: 'solo', planBefore: 'solo' });
    render(<AdminPaymentsCard />);
    const box = await ask(/^Undo payment/);
    expect(srv.asked.some((a) => a.fn === 'admin_refund_payment')).toBe(false);
    fireEvent.click(box.getByRole('button', { name: 'Undo approval' }));
    await waitFor(() => expect(srv.asked.find((a) => a.fn === 'admin_refund_payment')?.args).toMatchObject({ p_id: 7 }));
    expect(await screen.findByText(/^Undone/)).toBeInTheDocument();
  });
});

describe('AdminFeedbackCard', () => {
  it('saving one reply keeps the others that are typed but not saved', async () => {
    const list = [1, 2, 3].map((id) => ({ id, at: '2026-12-20T10:00:00Z', kind: 'idea', message: `m${id}`, page: '', status: 'new', reply: '', name: '', email: '', chamber: '' }));
    srv.rpc.admin_feedback = () => structuredClone(list);
    srv.rpc.admin_set_feedback = (a) => void Object.assign(list.find((f) => f.id === a.p_id)!, { reply: a.p_reply });
    render(<AdminFeedbackCard />);
    for (const id of [1, 2, 3]) fireEvent.change(await screen.findByLabelText(`Reply to message ${id}`), { target: { value: `reply ${id}` } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save, mark done' })[0]);
    await settle();
    await settle();
    expect(list[0].reply).toBe('reply 1');
    for (const id of [1, 2, 3]) expect(screen.getByLabelText(`Reply to message ${id}`)).toHaveValue(`reply ${id}`);
  });
});
