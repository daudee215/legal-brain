import { describe, expect, it, vi } from 'vitest';
import { briefingMessage, outcomeMessage, toWaNumber, waLink } from '../../src/lib/whatsapp';

describe('toWaNumber', () => {
  it('converts local mobile numbers to 92…', () => {
    expect(toWaNumber('0300-1234567')).toBe('923001234567');
    expect(toWaNumber('0321 7654321')).toBe('923217654321');
  });
  it('keeps international forms', () => {
    expect(toWaNumber('+92 300 1234567')).toBe('923001234567');
    expect(toWaNumber('0092-300-1234567')).toBe('923001234567');
    expect(toWaNumber('923001234567')).toBe('923001234567');
  });
  it('reads Urdu and Arabic digits', () => {
    expect(toWaNumber('۰۳۰۰-۱۲۳۴۵۶۷')).toBe('923001234567');
    expect(toWaNumber('+٩٢ ٣٠٠ ١٢٣٤٥٦٧')).toBe('923001234567');
  });
  it('accepts a bare 10-digit mobile', () => {
    expect(toWaNumber('3001234567')).toBe('923001234567');
  });
  it('drops the extra 0 people write after the country code', () => {
    expect(toWaNumber('+92 (0)300 1234567')).toBe('923001234567');
    expect(toWaNumber('+92-0300-1234567')).toBe('923001234567');
    expect(toWaNumber('0092 0300 1234567')).toBe('923001234567');
    expect(toWaNumber('+44 (0)7700 900123')).toBe('447700900123');
  });
  it('keeps a number from another country when its code is given', () => {
    expect(toWaNumber('+971 50 123 4567')).toBe('971501234567');
    expect(toWaNumber('00971501234567')).toBe('971501234567');
    expect(toWaNumber('+44 7700 900123')).toBe('447700900123');
    expect(toWaNumber('+1 416 555 0199')).toBe('14165550199');
    expect(toWaNumber('971501234567')).toBeNull(); // no + or 00: it could be anything
    expect(toWaNumber('+1234567')).toBeNull();
  });
  it('refuses a Pakistani mobile with a digit missing or extra, and still accepts a landline', () => {
    expect(toWaNumber('0300-123456')).toBeNull();
    expect(toWaNumber('0300-12345678')).toBeNull();
    expect(toWaNumber('042-35761234')).toBe('924235761234');
  });
  it('returns null for empty or junk', () => {
    expect(toWaNumber('')).toBeNull();
    expect(toWaNumber(undefined)).toBeNull();
    expect(toWaNumber('12345')).toBeNull();
  });
});

describe('waLink', () => {
  it('builds a link to a number with encoded text', () => {
    expect(waLink('0300-1234567', 'Hi & bye')).toBe('https://wa.me/923001234567?text=Hi%20%26%20bye');
  });
  it('falls back to the share picker without a number', () => {
    expect(waLink('', 'Hi')).toBe('https://wa.me/?text=Hi');
  });
});

describe('outcomeMessage', () => {
  it('has the case, what happened, the next date and an Urdu line', () => {
    const m = outcomeMessage({ clientName: 'Muhammad Usman', caseTitle: 'Usman v. State', caseNo: 'Crl. 1/2026', court: 'LHC', happened: 'Adjourned', nextDate: '2026-12-07T09:00:00+05:00' });
    expect(m).toContain('Usman v. State');
    expect(m).toContain('Adjourned');
    expect(m).toContain('7 Dec 2026');
    expect(m).toMatch(/[؀-ۿ]/);
  });
  it('names the day when the hearing was not today, in both languages', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T06:00:00Z') });
    const m = { caseTitle: 'A v. B', happened: 'Adjourned', nextDate: '2027-01-07' };
    const late = outcomeMessage({ ...m, hearingDate: '2026-12-21T09:00:00+05:00' });
    expect(late).toContain('Hearing on 21 Dec 2026: Adjourned.');
    expect(late).toContain('کی 21 دسمبر 2026 کی کارروائی:');
    expect(late).not.toMatch(/Today|آج/);
    expect(outcomeMessage({ ...m, hearingDate: '2026-12-26' })).toBe(outcomeMessage(m));
    expect(outcomeMessage(m)).toContain('Today: Adjourned.');
    vi.useRealTimers();
  });
  it('mentions the result when decided', () => {
    const m = outcomeMessage({ caseTitle: 'A v. B', happened: 'Decided', result: 'Suit decreed' });
    expect(m).toContain('Suit decreed');
    expect(m).not.toContain('Next date');
  });
});

describe('briefingMessage', () => {
  it('lists each hearing with time and court', () => {
    const m = briefingMessage('2026-11-23', [
      { title: 'A v. B', caseNo: '1/2026', court: 'LHC', time: '09:00 AM', courtRoom: '4', srNo: 12 },
      { title: 'C v. D', caseNo: '2/2026', court: 'IHC', time: '11:00 AM' },
    ]);
    expect(m).toContain('23 Nov 2026');
    expect(m).toContain('1. 09:00 AM · LHC — A v. B (1/2026) · Ct 4, Sr. 12');
    expect(m).toContain('2. 11:00 AM · IHC — C v. D (2/2026)');
  });
  it('says so when the day is empty', () => {
    expect(briefingMessage('2026-11-23', [])).toContain('No hearings');
  });
});
