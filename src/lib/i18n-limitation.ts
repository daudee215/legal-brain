import type { Entry } from './i18n-dict';

/** The limitation calculator and the remedy pickers. Keys: `lim.`. Remedy names are in src/data/urduNames.ts. */
export const LIMITATION = {
  'lim.title': { en: 'Limitation calculator', ur: 'میعاد کا حساب' },
  'lim.remedy': { en: 'Remedy', ur: 'چارہ جوئی' },
  'lim.runsFrom': { en: 'Runs from', ur: 'میعاد شروع' },
  'lim.start': { en: 'Date the period starts', ur: 'میعاد شروع ہونے کی تاریخ' },
  'lim.copies': { en: 'Days spent obtaining copies (s.12)', ur: 'نقول حاصل کرنے میں لگے دن (دفعہ 12)' },
  'lim.lastDate': { en: 'Last date to file', ur: 'دائر کرنے کی آخری تاریخ' },
  'lim.daysFrom': { en: '{n} days from {date}', ur: '{date} سے {n} دن' },
  'lim.holiday': {
    en: 'If the last day falls on a court holiday, it may be filed on the next working day (s.4 Limitation Act).',
    ur: 'اگر آخری دن عدالتی چھٹی ہو تو اگلے کام کے دن دائر کیا جا سکتا ہے (دفعہ 4 قانونِ میعاد)۔',
  },
  'lim.group.appeal': { en: 'Appeals, revisions and reviews', ur: 'اپیلیں، نگرانیاں اور نظرِ ثانی' },
  'lim.group.application': { en: 'Applications', ur: 'درخواستیں' },
  'lim.group.suit': { en: 'Suits', ur: 'دعوے' },
  'lim.days': { en: '{n} days', ur: '{n} دن' },
  'lim.months': { en: '{n} months', ur: '{n} ماہ' },
  'lim.month': { en: '1 month', ur: '1 ماہ' },
  'lim.years': { en: '{n} years', ur: '{n} سال' },
  'lim.year': { en: '1 year', ur: '1 سال' },
} satisfies Record<string, Entry>;
