import type { Entry } from './i18n-dict';

/** English and Urdu strings for "Report a problem / suggest". Keys are prefixed `fb.`. */
export const FEEDBACK = {
  'fb.menu': { en: 'Report a problem / suggest', ur: 'مسئلہ بتائیں / تجویز دیں' },
  'fb.title': { en: 'Tell us what to fix or add', ur: 'بتائیں کیا ٹھیک کریں یا شامل کریں' },
  'fb.kind': { en: 'What is it?', ur: 'یہ کیا ہے؟' },
  'fb.problem': { en: 'Something is wrong', ur: 'کچھ غلط ہے' },
  'fb.idea': { en: 'An idea or request', ur: 'کوئی خیال یا درخواست' },
  'fb.question': { en: 'A question', ur: 'ایک سوال' },
  'fb.message': { en: 'Your message', ur: 'آپ کا پیغام' },
  'fb.placeholder': {
    en: 'What happened, or what would help you? e.g. "The Lahore list did not show my case WP 1234/2026".',
    ur: 'کیا ہوا، یا کیا چیز آپ کی مدد کرے گی؟ مثلاً "لاہور کی فہرست میں میرا مقدمہ WP 1234/2026 نہیں آیا"۔',
  },
  'fb.private': {
    en: 'Only the Wakeel Pro team reads this. We also see which page you were on, not your cases.',
    ur: 'یہ صرف وکیل پرو کی ٹیم پڑھتی ہے۔ ہمیں صرف یہ پتا چلتا ہے کہ آپ کس صفحے پر تھے، آپ کے مقدمات نہیں۔',
  },
  'fb.send': { en: 'Send', ur: 'بھیجیں' },
  'fb.short': { en: 'Please write a few words.', ur: 'براہ کرم چند الفاظ لکھیں۔' },
  'fb.sent': { en: 'Thank you. We read every message.', ur: 'شکریہ۔ ہم ہر پیغام پڑھتے ہیں۔' },
  'fb.earlier': { en: 'Your earlier messages', ur: 'آپ کے پچھلے پیغامات' },
  'fb.reply': { en: 'Reply', ur: 'جواب' },
  'fb.status.new': { en: 'Sent', ur: 'بھیج دیا' },
  'fb.status.seen': { en: 'Read', ur: 'پڑھ لیا' },
  'fb.status.done': { en: 'Done', ur: 'مکمل' },
} satisfies Record<string, Entry>;
