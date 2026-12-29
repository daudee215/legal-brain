import { describe, expect, it } from 'vitest';
import { formatDate, formatPk, formatPkIn, setScreenDateLang } from '../../src/lib/dates';

describe('dates in Urdu', () => {
  it('names the month in Urdu, in Pakistan time', () => {
    expect(formatPkIn('2026-12-11', 'ur')).toBe('11 دسمبر 2026');
    expect(formatPkIn('2026-01-31T20:30:00Z', 'ur')).toBe('1 فروری 2026');
    expect(formatPkIn('2026-12-11', 'en')).toBe('11 Dec 2026');
  });

  it('screen dates follow the app language; documents and messages stay English', () => {
    setScreenDateLang('ur');
    // An invisible right-to-left mark keeps the day beside its month when the date follows English text.
    expect(formatDate('2026-05-03')).toBe('\u200F3 مئی 2026');
    expect(formatPkIn('2026-05-03', 'ur')).toBe('3 مئی 2026');
    expect(formatPk('2026-05-03')).toBe('3 May 2026');
    setScreenDateLang('en');
    expect(formatDate('2026-05-03')).toBe('3 May 2026');
  });
});

describe('times in Urdu', () => {
  it('says morning, afternoon, evening or night, in Pakistan time', async () => {
    const { formatTimeIn } = await import('../../src/lib/dates');
    expect(formatTimeIn('2026-12-11T09:00:00+05:00', 'ur')).toBe('صبح 9:00');
    expect(formatTimeIn('2026-12-11T08:30:00Z', 'ur')).toBe('دوپہر 1:30');
    expect(formatTimeIn('2026-12-11T17:05:00+05:00', 'ur')).toBe('شام 5:05');
    expect(formatTimeIn('2026-12-11T21:00:00+05:00', 'ur')).toBe('رات 9:00');
    expect(formatTimeIn('2026-12-11T09:00:00+05:00', 'en')).toBe('09:00 AM');
  });
});
