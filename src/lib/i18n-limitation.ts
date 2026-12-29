import type { Entry } from './i18n-dict';

/**
 * The limitation calculator, the remedy pickers and the countdown cards. Keys: `lim.`. Remedy names and start events are in
 * src/data/urduNames.ts; the cards also use `dl.*` (i18n-today.ts) and `edit.deadline.*` (i18n-edit.ts).
 */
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

  // Warnings on remedies that are easy to pick for the wrong case (Remedy.warn in limitation.ts).
  'lim.warn.civilAppeal': {
    en: '90 days is the general period under the CPC. An appeal from a Banking Court or a Punjab Consumer Court has 30 days. Other special laws set their own periods, so check the law your case was decided under.',
    ur: '90 دن ضابطہ دیوانی کی عام میعاد ہے۔ بینکنگ کورٹ یا پنجاب کی کنزیومر کورٹ کے فیصلے کے خلاف اپیل کے 30 دن ہیں۔ دوسرے خصوصی قوانین کی اپنی میعاد ہے، اس لیے وہ قانون دیکھیں جس کے تحت فیصلہ ہوا۔',
  },
  'lim.warn.conviction': {
    en: '60 days is the general period under the CrPC. A death sentence has 30 days, an Anti-Terrorism Court 15 days, and an Accountability Court or a Banking Court 30 days. Other special laws set their own periods. If one of these is your case, change the remedy.',
    ur: '60 دن ضابطہ فوجداری کی عام میعاد ہے۔ سزائے موت کے خلاف 30 دن، انسدادِ دہشت گردی عدالت سے 15 دن اور احتساب عدالت یا بینکنگ کورٹ سے 30 دن ہیں۔ دوسرے خصوصی قوانین کی اپنی میعاد ہے۔ اگر آپ کا مقدمہ ان میں سے ہے تو چارہ جوئی بدلیں۔',
  },
  'lim.warn.death': {
    en: 'The official text of Art. 150 says 30 days, but a 2020 Lahore High Court judgment prints it as 7 days. File within 7 days if you can, and check the current text. If an Anti-Terrorism Court passed the sentence, the period is 15 days: change the remedy.',
    ur: 'آرٹیکل 150 کے سرکاری متن میں 30 دن ہیں، مگر لاہور ہائی کورٹ کے 2020 کے ایک فیصلے میں 7 دن لکھے ہیں۔ ہو سکے تو 7 دن کے اندر دائر کریں اور موجودہ متن دیکھ لیں۔ اگر سزا انسدادِ دہشت گردی عدالت نے دی ہو تو میعاد 15 دن ہے: چارہ جوئی بدلیں۔',
  },
  'lim.warn.acquittal': {
    en: '6 months is for an acquittal under the CrPC. If an Anti-Terrorism Court or an Accountability Court acquitted, the appeal has 30 days (Anti-Terrorism Act, s.25(4); NAB Ordinance, s.32(a)).',
    ur: '6 ماہ ضابطہ فوجداری کے تحت بریت کے لیے ہیں۔ اگر بریت انسدادِ دہشت گردی عدالت یا احتساب عدالت سے ہو تو اپیل کے 30 دن ہیں (انسدادِ دہشت گردی ایکٹ، دفعہ 25(4)؛ نیب آرڈیننس، دفعہ 32)۔',
  },
  'lim.warn.acquittalComplaint': {
    en: '60 days is for an acquittal under the CrPC. If an Anti-Terrorism Court acquitted, its Act gives the complainant 30 days to appeal (s.25(4B)), so ask for leave within that time.',
    ur: '60 دن ضابطہ فوجداری کے تحت بریت کے لیے ہیں۔ اگر بریت انسدادِ دہشت گردی عدالت سے ہو تو اس کے ایکٹ میں مستغیث کے پاس اپیل کے 30 دن ہیں (دفعہ 25(4-بی))، اس لیے اجازت کی درخواست بھی اسی مدت میں دیں۔',
  },
  'lim.warn.review': {
    en: '90 days is not for every review. It is 20 days for a High Court order in a writ petition or other original matter, and 15 days for small causes. The Supreme Court has its own rules. If one of these is your case, change the remedy.',
    ur: '90 دن ہر نظرِ ثانی کے لیے نہیں۔ رٹ پٹیشن یا ابتدائی اختیارِ سماعت میں ہائی کورٹ کے حکم پر 20 دن اور عدالتِ خفیفہ کے فیصلے پر 15 دن ہیں۔ سپریم کورٹ کے اپنے قواعد ہیں۔ اگر آپ کا مقدمہ ان میں سے ہے تو چارہ جوئی بدلیں۔',
  },
  'lim.warn.cpla': {
    en: 'A High Court judgment in a writ petition (Art. 199), or in a case it certifies as raising a constitutional question, goes to the Federal Constitutional Court, not the Supreme Court (Art. 175F), and in rent and family writs, except guardianship, no further appeal lies. That court’s period is not in this list: check its rules. The 60 days here come from the old 1980 Rules, so check the Supreme Court Rules 2025, separately for civil and criminal petitions.',
    ur: 'رٹ پٹیشن (آرٹیکل 199) میں، یا جس مقدمے میں ہائی کورٹ آئینی سوال کی تصدیق کرے، ہائی کورٹ کا فیصلہ سپریم کورٹ نہیں بلکہ وفاقی آئینی عدالت میں جاتا ہے (آرٹیکل 175-ایف)، اور کرایہ داری اور خاندانی مقدمات کی رٹوں میں، سوائے گارڈین شپ کے، آگے اپیل نہیں ہوتی۔ اس عدالت کی میعاد اس فہرست میں نہیں: اس کے قواعد دیکھیں۔ یہاں 60 دن 1980 کے پرانے قواعد سے ہیں، اس لیے سپریم کورٹ رولز 2025 دیکھیں، دیوانی اور فوجداری درخواستوں کے لیے الگ الگ۔',
  },

  // The countdown cards and the form that starts one.
  'lim.cards': { en: 'Limitation deadlines', ur: 'میعادِ سماعت' },
  'lim.startOne': { en: 'Start countdown', ur: 'الٹی گنتی شروع کریں' },
  'lim.close': { en: 'Close', ur: 'بند کریں' },
  'lim.empty': { en: 'No limitation countdowns', ur: 'کوئی الٹی گنتی نہیں' },
  'lim.emptyBody': {
    en: 'When an order is passed, start a countdown for the appeal or revision.',
    ur: 'حکم آتے ہی اپیل یا نگرانی کی الٹی گنتی شروع کریں۔',
  },
  'lim.onTrack': { en: 'On track', ur: 'وقت باقی ہے' },
  'lim.daysOver': { en: 'days overdue', ur: 'دن زائد المیعاد' },
  'lim.dayOver': { en: 'day overdue', ur: 'دن زائد المیعاد' },
  'lim.lastToday': { en: 'Last day is today', ur: 'آج آخری دن ہے' },
  'lim.daysLeft': { en: 'days left', ur: 'دن باقی' },
  'lim.dayLeft': { en: 'day left', ur: 'دن باقی' },
  'lim.filedOn': { en: 'Filed {date}', ur: '{date} کو دائر' },
  'lim.starts': { en: 'Period starts', ur: 'میعاد کا آغاز' },
  'lim.checkStart': { en: 'Check that {date} is that date.', ur: 'دیکھ لیں کہ {date} وہی تاریخ ہے۔' },
  'lim.lastDay': { en: 'Last day to file', ur: 'دائر کرنے کا آخری دن' },
  'lim.copyTime': { en: 'Copy time excluded', ur: 'نقل کا وقت (منہا)' },
  'lim.copyDays': { en: '{n} days (s.12)', ur: '{n} دن (دفعہ 12)' },
  'lim.copyNone': { en: 'None', ur: 'کوئی نہیں' },
  'lim.copyNotCounted': { en: 'Not counted for this remedy', ur: 'اس چارہ جوئی میں منہا نہیں ہوتا' },
  'lim.copyDates': { en: 'Copy dates', ur: 'نقل کی تاریخیں' },
  'lim.copySaved': { en: 'Copy dates saved — countdown updated', ur: 'نقل کی تاریخیں محفوظ، الٹی گنتی درست ہو گئی' },
  'lim.save': { en: 'Save', ur: 'محفوظ کریں' },
  'lim.markFiled': { en: 'Mark filed', ur: 'دائر ہو گیا' },
  'lim.markedFiled': { en: 'Marked as filed', ur: 'دائر شدہ لکھ دیا گیا' },
  'lim.undoFiled': { en: 'Undo filed', ur: 'دائر شدہ واپس لیں' },
  'lim.undone': { en: 'Marked as not filed', ur: 'غیر دائر شدہ لکھ دیا گیا' },
  'lim.delete': { en: 'Delete countdown', ur: 'الٹی گنتی حذف کریں' },
  'lim.deleteAsk': { en: 'Delete this countdown?', ur: 'کیا یہ الٹی گنتی حذف کرنی ہے؟' },
  'lim.deleted': { en: 'Countdown deleted', ur: 'الٹی گنتی حذف ہو گئی' },
  'lim.started': { en: 'Countdown started', ur: 'الٹی گنتی شروع ہو گئی' },
  'lim.pickCase': { en: 'Pick a case…', ur: 'مقدمہ چنیں…' },
  'lim.notePh': { en: 'e.g. against conviction', ur: 'مثلاً سزا کے خلاف' },
  // Errors thrown in src/lib/deadlines.ts.
  'lim.err.case': { en: 'Pick a case', ur: 'مقدمہ چنیں' },
  'lim.err.remedy': { en: 'Pick a remedy', ur: 'چارہ جوئی چنیں' },
  'lim.err.start': { en: 'Enter the date the period starts', ur: 'میعاد شروع ہونے کی تاریخ لکھیں' },
  'lim.err.copy': { en: 'Copy ready date is before the date applied', ur: 'نقل تیار ہونے کی تاریخ درخواست کی تاریخ سے پہلے ہے' },
  'lim.err.gone': { en: 'Deadline not found', ur: 'یہ الٹی گنتی نہیں ملی' },
} satisfies Record<string, Entry>;
