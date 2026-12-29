import type { Entry } from './i18n-dict';

/** English and Urdu strings for hearing reminders on the phone. Keys are prefixed `push.`. */
export const PUSH = {
  'push.title': { en: 'Hearing reminders on this phone', ur: 'اس فون پر پیشی کی یاد دہانی' },
  'push.intro': {
    en: 'A notification the evening before each hearing day and again that morning, even when Wakeel Pro is closed. It says how many hearings and in which courts, never a client’s name, because phones show it on the lock screen.',
    ur: 'ہر پیشی والے دن سے پہلی شام اور پھر اسی صبح اطلاع، چاہے وکیل پرو بند ہو۔ اس میں صرف پیشیوں کی تعداد اور عدالتیں ہوتی ہیں، کسی موکل کا نام نہیں، کیونکہ فون اسے لاک اسکرین پر دکھاتا ہے۔',
  },
  'push.signIn': { en: 'Sign in to your chamber to get reminders on your phone.', ur: 'فون پر یاد دہانی کے لیے اپنے چیمبر میں سائن ان کریں۔' },
  'push.ios': {
    en: 'On iPhone and iPad: tap Share, then “Add to Home Screen”, open Wakeel Pro from the new icon, and switch reminders on here.',
    ur: 'آئی فون اور آئی پیڈ پر: Share دبائیں، پھر “Add to Home Screen”، نئے آئیکن سے وکیل پرو کھولیں، اور یہاں یاد دہانی چالو کریں۔',
  },
  'push.unsupported': { en: 'This browser cannot show reminders. Use Chrome on Android or a computer.', ur: 'یہ براؤزر یاد دہانی نہیں دکھا سکتا۔ اینڈرائیڈ یا کمپیوٹر پر Chrome استعمال کریں۔' },
  'push.blocked': {
    en: 'Notifications are blocked for this site. Allow them in the browser’s site settings (the lock icon next to the address), then reload this page.',
    ur: 'اس سائٹ کے لیے اطلاعات بند ہیں۔ براؤزر کی سائٹ سیٹنگز (ایڈریس کے ساتھ تالے کا نشان) میں اجازت دیں، پھر صفحہ دوبارہ کھولیں۔',
  },
  'push.evening': { en: 'Evening before', ur: 'پہلی شام' },
  'push.morning': { en: 'Morning of the hearing', ur: 'پیشی کی صبح' },
  'push.on': { en: 'Turn on reminders', ur: 'یاد دہانی چالو کریں' },
  'push.turningOn': { en: 'Turning on…', ur: 'چالو ہو رہی ہے…' },
  'push.isOn': { en: 'On for this phone', ur: 'اس فون پر چالو' },
  'push.off': { en: 'Turn off', ur: 'بند کریں' },
  'push.test': { en: 'Send a test', ur: 'آزمائشی اطلاع بھیجیں' },
  'push.testSent': { en: 'Test sent — it should appear in a few seconds.', ur: 'آزمائشی اطلاع بھیج دی گئی — چند سیکنڈ میں نظر آنی چاہیے۔' },
  'push.testNone': { en: 'The test did not reach this phone. Turn reminders off and on again.', ur: 'آزمائشی اطلاع اس فون تک نہیں پہنچی۔ یاد دہانی بند کر کے دوبارہ چالو کریں۔' },
  'push.enabled': { en: 'Reminders are on for this phone', ur: 'اس فون پر یاد دہانی چالو ہو گئی' },
  'push.disabled': { en: 'Reminders are off for this phone', ur: 'اس فون پر یاد دہانی بند ہو گئی' },
  'push.saved': { en: 'Reminder times saved', ur: 'یاد دہانی کے اوقات محفوظ' },
  'push.denied': { en: 'Notifications were not allowed, so reminders stay off.', ur: 'اطلاعات کی اجازت نہیں دی گئی، اس لیے یاد دہانی بند ہے۔' },
  'push.failed': { en: 'Could not change reminders: {error}', ur: 'یاد دہانی تبدیل نہیں ہو سکی: {error}' },
  'push.notReady': { en: 'Reminders are being set up on our side and will be available soon.', ur: 'یاد دہانی کا نظام تیار کیا جا رہا ہے، جلد دستیاب ہو گا۔' },
  'push.otherPhones': { en: 'Each phone or computer is switched on separately.', ur: 'ہر فون یا کمپیوٹر پر الگ سے چالو کریں۔' },
  'push.signOutOff': {
    en: 'Signing out turns reminders off on this device. Turn them on again after you log in.',
    ur: 'لاگ آؤٹ کرنے سے اس ڈیوائس پر یاد دہانی بند ہو جاتی ہے۔ لاگ اِن کرنے کے بعد اسے دوبارہ چالو کریں۔',
  },
  'push.am': { en: '{h} am', ur: 'صبح {h} بجے' },
  'push.pm': { en: '{h} pm', ur: 'شام {h} بجے' },
  'push.night': { en: '{h} pm', ur: 'رات {h} بجے' },
  'push.nudge': { en: 'Get tomorrow’s hearings as a phone notification, even with the app closed.', ur: 'کل کی پیشیوں کی اطلاع فون پر پائیں، چاہے ایپ بند ہو۔' },
  'push.nudgeGo': { en: 'Set up reminders', ur: 'یاد دہانی چالو کریں' },
  'push.nudgeHide': { en: 'Not now', ur: 'ابھی نہیں' },
  'push.stopped': { en: 'Hearing reminders no longer reach this phone. Turn them on again.', ur: 'پیشی کی یاد دہانی اب اس فون پر نہیں آ رہی۔ اسے دوبارہ چالو کریں۔' },
  'push.stoppedGo': { en: 'Turn on again', ur: 'دوبارہ چالو کریں' },
} satisfies Record<string, Entry>;
