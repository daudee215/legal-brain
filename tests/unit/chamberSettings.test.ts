import { beforeEach, describe, expect, it } from 'vitest';
import { invoiceIssued, nextInvoiceNumber, saveProfile, setNextInvoice, settingsOf } from '../../src/lib/chamberSettings';
import { getDb, startFresh } from '../../src/lib/store';

describe('setNextInvoice', () => {
  beforeEach(() => {
    window.localStorage.clear();
    startFresh();
  });

  it('is the one thing that can lower the number, and keeps the letterhead', () => {
    saveProfile({ phone: '0300 1234567' });
    invoiceIssued(2026, 2026);
    invoiceIssued(4, 2026);
    expect(nextInvoiceNumber(getDb(), 2026)).toBe(2027);
    setNextInvoice(5, 2026);
    expect(nextInvoiceNumber(getDb(), 2026)).toBe(5);
    expect(settingsOf(getDb())?.profile?.phone).toBe('0300 1234567');
    saveProfile({ phone: '0300 7654321' });
    expect(nextInvoiceNumber(getDb(), 2026)).toBe(5);
  });

  it('takes only a number an invoice can carry', () => {
    setNextInvoice(5, 2026);
    for (const n of [0, -1, 1.5, 100000, NaN]) setNextInvoice(n, 2026);
    expect(nextInvoiceNumber(getDb(), 2026)).toBe(5);
  });
});
