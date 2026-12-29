import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const who = vi.hoisted(() => ({ role: 'senior' as 'senior' | 'junior', plan: 'chamber' as 'chamber' | 'solo' }));
const made = vi.hoisted(() => [] as { invoiceNo: string; less?: number }[]);
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: who.role, plan: who.plan, cloud: false, member: { id: 'm1', name: 'Adv. Test', role: who.role } }),
}));
vi.mock('../../src/lib/files', async (original) => ({ ...(await original<object>()), downloadBlob: () => {} }));
vi.mock('../../src/lib/pdfDocs', () => ({
  invoicePdf: async (p: { invoiceNo: string; less?: number }) => {
    made.push(p);
    return new Uint8Array();
  },
}));

import { InvoiceButton } from '../../src/components/fees/InvoiceDialog';
import { nextInvoiceNumber } from '../../src/lib/chamberSettings';
import { addCase, addClient, addPayment, addWork, upsertFee } from '../../src/lib/mutations';
import { getDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

let clientId = '';
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T06:00:00Z') });
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  who.role = 'senior';
  who.plan = 'chamber';
  made.length = 0;
  clientId = addClient({ name: 'Ali Raza' }).id;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const kase = (title: string) => addCase({ title, caseNo: '1/2026', category: 'Civil', courtId: 'lhc', clientId }).id;
/** Open the invoice window, optionally type a number, and download. */
async function issue(no?: string) {
  const n = made.length;
  render(<InvoiceButton clientId={clientId} clientName="Ali Raza" />);
  fireEvent.click(screen.getByRole('button', { name: 'Invoice' }));
  const box = screen.getByLabelText<HTMLInputElement>('Invoice number');
  const offered = box.value;
  if (no) fireEvent.change(box, { target: { value: no } });
  const text = document.body.textContent ?? '';
  fireEvent.click(screen.getByRole('button', { name: 'Download invoice' }));
  await waitFor(() => expect(made).toHaveLength(n + 1));
  await waitFor(() => expect(screen.queryByLabelText('Invoice number')).toBeNull());
  cleanup();
  return { offered, text };
}

describe('Invoice number', () => {
  beforeEach(() => upsertFee(kase('A v. B'), 100000));

  it('counts on from a number typed by hand, so it is never offered to a second client', async () => {
    expect((await issue()).offered).toBe('INV-2026-001');
    const typed = await issue('INV-2026-003');
    expect(typed.offered).toBe('INV-2026-002');
    expect(typed.text).toContain('INV-2026-004');
    expect((await issue()).offered).toBe('INV-2026-004');
  });
  it('warns when the number may already have been used, and does not go back', async () => {
    await issue('INV-2026-041');
    expect((await issue('INV-2026-007')).text).toContain('may already be on another invoice');
    expect(nextInvoiceNumber(getDb(), 2026)).toBe(42);
  });
  it('a slip far ahead of the series, or a number of the chamber’s own, does not move it', async () => {
    expect((await issue('INV-2026-2026')).text).toContain('INV-2026-001 again');
    expect((await issue('41/2026')).text).toContain('INV-2026-001 again');
    expect(nextInvoiceNumber(getDb(), 2026)).toBe(1);
  });
  it('tells anyone but a senior that the number is not kept', async () => {
    who.role = 'junior';
    expect((await issue()).text).toContain('Only a senior’s invoices move the number on');
    expect(nextInvoiceNumber(getDb(), 2026)).toBe(1);
  });
});

describe('What the invoice window says', () => {
  const open = () => {
    upsertFee(kase('A v. B'), 100000);
    render(<InvoiceButton clientId={clientId} clientName="Ali Raza" />);
    fireEvent.click(screen.getByRole('button', { name: 'Invoice' }));
  };
  it('the invoice was made, after the window has closed', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Download invoice' }));
    expect(await screen.findByText('Invoice INV-2026-001 downloaded')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('sends a solo lawyer to a settings tab they have', () => {
    who.plan = 'solo';
    open();
    expect(document.body.textContent).not.toMatch(/Chamber profile|inv\.noTaxHint/);
  });
});

describe('Money received with no agreed fee', () => {
  it('is pointed out, and comes off only when the lawyer says so', async () => {
    const id = kase('A v. B');
    addPayment(id, { date: '2026-12-01', amount: 50000, mode: 'Cash' });
    addWork(id, { date: '2026-12-02', minutes: 1200, note: 'Drafting' });
    render(<InvoiceButton clientId={clientId} clientName="Ali Raza" />);
    fireEvent.click(screen.getByRole('button', { name: 'Invoice' }));
    fireEvent.change(screen.getByLabelText(/Hourly rate/), { target: { value: '5000' } });
    expect(document.body.textContent).toContain('Rs 50,000 already received');
    const due = () => screen.getByText('Amount due').parentElement!.textContent;
    expect(due()).toContain('Rs 100,000');
    fireEvent.change(screen.getByLabelText(/Take off this invoice/), { target: { value: '30000' } });
    expect(due()).toContain('Rs 70,000');
    fireEvent.click(screen.getByRole('button', { name: 'Download invoice' }));
    await waitFor(() => expect(made).toHaveLength(1));
    expect(made[0].less).toBe(30000);
  });
  it('says nothing when every payment is part of an agreed fee', () => {
    const id = kase('A v. B');
    upsertFee(id, 100000);
    addPayment(id, { date: '2026-12-01', amount: 50000, mode: 'Cash' });
    render(<InvoiceButton clientId={clientId} clientName="Ali Raza" />);
    fireEvent.click(screen.getByRole('button', { name: 'Invoice' }));
    expect(screen.queryByLabelText(/Take off this invoice/)).toBeNull();
  });
});
