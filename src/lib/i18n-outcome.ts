import type { Entry } from './i18n-dict';

/** English and Urdu strings for the Record outcome dialog. Keys are prefixed `out.`. */
export const OUTCOME = {
  'out.title': { en: 'Record outcome', ur: 'کارروائی درج کریں' },
  'out.close': { en: 'Close', ur: 'بند کریں' },
  'out.saved': { en: 'Saved', ur: 'محفوظ ہو گیا' },
  'out.nextOn': { en: ' — next date {date}', ur: ' — اگلی تاریخ {date}' },
  'out.tellClient': { en: 'Tell the client on WhatsApp', ur: 'موکل کو واٹس ایپ پر بتائیں' },
  'out.noPhone': {
    en: 'No phone on file — WhatsApp will ask you to pick the chat.',
    ur: 'فون نمبر درج نہیں — واٹس ایپ آپ سے چیٹ منتخب کرنے کو کہے گا۔',
  },
  'out.done': { en: 'Done', ur: 'ٹھیک ہے' },
  'out.whatHappened': { en: 'What happened?', ur: 'کیا ہوا؟' },
  'out.kind.Adjourned': { en: 'Adjourned', ur: 'ملتوی' },
  'out.kind.Arguments heard': { en: 'Arguments heard', ur: 'دلائل سنے گئے' },
  'out.kind.Evidence recorded': { en: 'Evidence recorded', ur: 'شہادت قلمبند' },
  'out.kind.Reserved': { en: 'Reserved', ur: 'فیصلہ محفوظ' },
  'out.kind.Decided': { en: 'Decided', ur: 'فیصلہ ہو گیا' },
  'out.kind.Disposed': { en: 'Disposed', ur: 'نمٹا دیا گیا' },
  'out.kind.Notice issued': { en: 'Notice issued', ur: 'نوٹس جاری' },
  'out.kind.Proxy/adjournment sought': { en: 'Proxy/adjournment sought', ur: 'التوا کی درخواست' },
  'out.kind.Hearing held': { en: 'Hearing held', ur: 'سماعت ہوئی' },
  'out.result': { en: 'Result', ur: 'نتیجہ' },
  'out.resultPh': { en: 'e.g. Suit decreed with costs', ur: 'مثلاً دعویٰ مع خرچہ ڈگری ہوا' },
  'out.nextDate': { en: 'Next date', ur: 'اگلی تاریخ' },
  'out.optional': { en: ' (optional)', ur: ' (اختیاری)' },
  'out.plusDays': { en: '+{n} days', ur: '+{n} دن' },
  'out.stage': { en: 'Stage (optional)', ur: 'مرحلہ (اختیاری)' },
  'out.stagePh': { en: 'e.g. Evidence, Final arguments', ur: 'مثلاً شہادت، حتمی دلائل' },
  'out.proceedings': { en: 'Proceedings', ur: 'کارروائی' },
  'out.voiceLang': { en: 'Voice language', ur: 'آواز کی زبان' },
  'out.voiceStart': { en: 'Start voice note', ur: 'آواز سے لکھنا شروع کریں' },
  'out.voiceStop': { en: 'Stop voice note', ur: 'آواز سے لکھنا بند کریں' },
  'out.voice': { en: 'Voice note', ur: 'آواز سے لکھیں' },
  'out.stop': { en: 'Stop', ur: 'روکیں' },
  'out.proceedingsPh': {
    en: "e.g. Respondent's counsel sought time to file reply.",
    ur: 'مثلاً مسئول علیہ کے وکیل نے جواب داخل کرنے کے لیے وقت مانگا۔',
  },
  'out.cancel': { en: 'Cancel', ur: 'منسوخ' },
  'out.save': { en: 'Save outcome', ur: 'کارروائی محفوظ کریں' },
  'out.err.pick': { en: 'Pick what happened, or write it.', ur: 'منتخب کریں کہ کیا ہوا، یا لکھ دیں۔' },
  'out.err.next': {
    en: 'Pick the next date — or choose Reserved / Decided / Disposed.',
    ur: 'اگلی تاریخ منتخب کریں — یا فیصلہ محفوظ / فیصلہ ہو گیا / نمٹا دیا گیا چنیں۔',
  },
  'out.err.result': {
    en: 'Write the result in one line (e.g. “Suit decreed with costs”).',
    ur: 'نتیجہ ایک سطر میں لکھیں (مثلاً “دعویٰ مع خرچہ ڈگری ہوا”)۔',
  },
  'out.err.save': { en: 'Could not save', ur: 'محفوظ نہیں ہو سکا' },
  'out.hearingDate': { en: 'Hearing date', ur: 'پیشی کی تاریخ' },
  'out.err.hearing': { en: 'Pick the hearing date, today or earlier.', ur: 'پیشی کی تاریخ چنیں، آج یا اس سے پہلے کی۔' },
  'out.err.nextDay': { en: 'Pick a next date from today onwards.', ur: 'اگلی تاریخ آج یا اس کے بعد کی چنیں۔' },
  'out.sunday': { en: 'This is a Sunday. Check the date.', ur: 'یہ اتوار ہے۔ تاریخ دیکھ لیں۔' },

  /* Munshi Mode (app/app/munshi): a case already recorded today, and a person without the right to record. */
  'out.munshi.recorded': { en: 'Saved today', ur: 'آج درج ہو گیا' },
  'out.munshi.recordedNext': { en: 'Saved · next date {n}', ur: 'درج ہو گیا · اگلی تاریخ {n}' },
  'out.munshi.again': { en: 'Today’s hearing is already saved. Save again only to correct it.', ur: 'آج کی کارروائی درج ہو چکی ہے۔ صرف درستی کے لیے دوبارہ درج کریں۔' },
  'out.munshi.same': { en: 'This is already saved.', ur: 'یہ پہلے ہی درج ہے۔' },
  'out.munshi.clears': { en: 'This removes the next date {n}. Was judgment reserved?', ur: 'اس سے اگلی تاریخ {n} ہٹ جائے گی۔ کیا فیصلہ محفوظ ہوا؟' },
  'out.munshi.correction': { en: 'Correction', ur: 'درستی' },
  'out.munshi.noRight': { en: 'Your senior has not given you the right to record hearings or notes.', ur: 'سینئر نے آپ کو کارروائی یا نوٹ درج کرنے کی اجازت نہیں دی۔' },
} satisfies Record<string, Entry>;

/** English and Urdu strings for News & Notifications. Keys are prefixed `news.`. */
export const NEWS = {
  'news.title': { en: 'News & Notifications', ur: 'خبریں اور اطلاعات' },
  'news.subtitle': { en: 'Your notifications, and legal news once it arrives.', ur: 'آپ کی اطلاعات، اور قانونی خبریں جب دستیاب ہوں۔' },
  'news.tab.news': { en: 'News', ur: 'خبریں' },
  'news.tab.notifications': { en: 'Notifications', ur: 'اطلاعات' },
  'news.soon': { en: 'Legal news is coming soon.', ur: 'قانونی خبریں جلد آ رہی ہیں۔' },
  'news.soonBody': { en: 'We will only show news from named, trustworthy sources.', ur: 'ہم صرف نامزد، قابلِ اعتماد ذرائع کی خبریں دکھائیں گے۔' },
  'news.unread': { en: '{n} unread', ur: '{n} نہ پڑھی گئیں' },
  'news.allRead': { en: 'All read', ur: 'سب پڑھ لی گئیں' },
  'news.markAll': { en: 'Mark all read', ur: 'سب کو پڑھا ہوا کریں' },
  'news.new': { en: 'New', ur: 'نئی' },
  'news.kind.hearing': { en: 'hearing', ur: 'پیشی' },
  'news.kind.judgment': { en: 'judgment', ur: 'فیصلہ' },
  'news.kind.news': { en: 'news', ur: 'خبر' },
  'news.kind.system': { en: 'system', ur: 'نظام' },
  'news.phone': { en: 'Want hearing reminders on your phone, even with the app closed?', ur: 'پیشیوں کی یاد دہانی فون پر چاہیے، چاہے ایپ بند ہو؟' },
  'news.phoneGo': { en: 'Set them up in Account', ur: 'اکاؤنٹ میں چالو کریں' },
} satisfies Record<string, Entry>;

/** The "Remind clients" card on Today (components/reminders/ClientReminders.tsx). The messages themselves follow each client's language. */
export const REMIND = {
  'rem.title': { en: 'Remind clients · {day}', ur: 'مؤکلوں کو یاد دہانی · {day}' },
  'rem.count': { en: '{sent} of {total} reminded', ur: '{total} میں سے {sent} کو یاد دہانی ہو گئی' },
  'rem.help': {
    en: 'Each button opens WhatsApp with the reminder ready, in the language set for that client. Press Send there; the app remembers who has been reminded.',
    ur: 'ہر بٹن واٹس ایپ میں یاد دہانی تیار کھولتا ہے، اسی زبان میں جو اس مؤکل کے لیے چنی گئی ہے۔ وہاں بھیجیں دبائیں؛ ایپ یاد رکھتی ہے کہ کس کو یاد دہانی ہو چکی۔',
  },
  'rem.attend': { en: 'Ask clients to attend', ur: 'مؤکلوں سے حاضری کا کہیں' },
  'rem.bring': { en: 'Anything to bring? e.g. original CNIC (optional)', ur: 'کچھ ساتھ لانا ہے؟ مثلاً اصل شناختی کارڈ (اختیاری)' },
  'rem.bringAria': { en: 'Anything clients should bring', ur: 'مؤکل کیا ساتھ لائیں' },
  'rem.sendNext': { en: 'Send next', ur: 'اگلے کو بھیجیں' },
  'rem.allDone': { en: 'All reminded', ur: 'سب کو یاد دہانی ہو گئی' },
  'rem.restNeedNumber': { en: 'Rest need a number', ur: 'باقیوں کا نمبر درکار ہے' },
  'rem.noClient': { en: 'No client on file', ur: 'کوئی مؤکل درج نہیں' },
  'rem.reminded': { en: 'Reminded', ur: 'یاد دہانی ہو گئی' },
  'rem.undoAria': { en: 'Undo reminder for {name}', ur: '{name} کی یاد دہانی واپس لیں' },
  'rem.noWhatsApp': { en: 'No WhatsApp number', ur: 'واٹس ایپ نمبر نہیں' },
  'rem.copied': { en: 'Copied', ur: 'کاپی ہو گیا' },
  'rem.copy': { en: 'Copy', ur: 'کاپی' },
  'rem.markDone': { en: 'Mark done', ur: 'ہو گیا' },
  'rem.notYet': { en: 'Not yet', ur: 'ابھی نہیں' },
} satisfies Record<string, Entry>;

/** The referral card on the Chamber page (app/app/chamber/ReferCard.tsx). */
export const REFER = {
  'ref.title': { en: 'Bring a lawyer, get up to a month free', ur: 'کسی وکیل کو لائیں، ایک مہینہ تک مفت پائیں' },
  'ref.help': {
    en: 'Share your link. When a chamber that signs up with it makes its first payment, your chamber gets free days: a month of your plan, or fewer if they pay less per month than your plan costs. Your chamber needs to have paid at least once.',
    ur: 'اپنا لنک بھیجیں۔ جو چیمبر اس لنک سے شامل ہو کر پہلی ادائیگی کرے، آپ کے چیمبر کو مفت دن ملیں گے: آپ کے پلان کا ایک مہینہ، یا کم اگر ان کی ماہانہ ادائیگی آپ کے پلان سے کم ہو۔ اس کے لیے آپ کے چیمبر کی کم از کم ایک ادائیگی ضروری ہے۔',
  },
  'ref.linkAria': { en: 'Your referral link', ur: 'آپ کا ریفرل لنک' },
  'ref.copy': { en: 'Copy', ur: 'کاپی' },
  'ref.copied': { en: 'Copied', ur: 'کاپی ہو گیا' },
  'ref.whatsapp': { en: 'Share on WhatsApp', ur: 'واٹس ایپ پر بھیجیں' },
  'ref.stats': {
    en: '{joined} joined with your link · {paid} paid · {days} free days earned',
    ur: 'آپ کے لنک سے {joined} شامل ہوئے · {paid} نے ادائیگی کی · {days} مفت دن ملے',
  },
  'ref.message': {
    en: 'I keep my cases, hearings and cause lists in Wakeel Pro. Try it here: {link}\n\nمیرے مقدمات، پیشیاں اور کاز لسٹیں Wakeel Pro میں ہیں۔ آپ بھی آزمائیں: {link}',
    ur: 'میرے مقدمات، پیشیاں اور کاز لسٹیں Wakeel Pro میں ہیں۔ آپ بھی آزمائیں: {link}\n\nI keep my cases, hearings and cause lists in Wakeel Pro. Try it here: {link}',
  },
} satisfies Record<string, Entry>;
