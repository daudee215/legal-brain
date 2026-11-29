import type { Entry } from './i18n-dict';

/** Strings for Smart search (meaning-based search on Case Law and Laws). Keys are prefixed `smart.`. */
export const SMART = {
  'smart.toggle': { en: 'Smart search', ur: 'سمارٹ تلاش' },
  'smart.about': {
    en: 'Finds results by meaning, not just matching words — you can also search in Urdu. Runs on this device, free.',
    ur: 'صرف الفاظ نہیں، مطلب سے نتائج ڈھونڈتا ہے — اردو میں بھی تلاش کر سکتے ہیں۔ اسی ڈیوائس پر چلتا ہے، مفت۔',
  },
  'smart.firstUse': { en: 'First use downloads about {mb} MB once.', ur: 'پہلی بار تقریباً {mb} MB ایک ہی دفعہ ڈاؤن لوڈ ہوگا۔' },
  'smart.preparing': { en: 'Preparing smart search (one-time, about {mb} MB)… {pct}%', ur: 'سمارٹ تلاش تیار ہو رہی ہے (ایک ہی دفعہ، تقریباً {mb} MB)… {pct}%' },
  'smart.preparingCached': { en: 'Preparing smart search…', ur: 'سمارٹ تلاش تیار ہو رہی ہے…' },
  'smart.progressAria': { en: 'Smart search download', ur: 'سمارٹ تلاش ڈاؤن لوڈ' },
  'smart.on': { en: 'Results are ranked by meaning. Urdu and English both work.', ur: 'نتائج مطلب کے لحاظ سے ترتیب دیے گئے ہیں۔ اردو اور انگریزی دونوں چلتی ہیں۔' },
  'smart.searching': { en: 'Searching by meaning…', ur: 'مطلب سے تلاش جاری ہے…' },
  'smart.unavailableDevice': {
    en: 'Smart search can’t run on this device or browser, so keyword search is shown.',
    ur: 'سمارٹ تلاش اس ڈیوائس یا براؤزر پر نہیں چل سکتی، اس لیے الفاظ والی تلاش دکھائی جا رہی ہے۔',
  },
  'smart.unavailableFailed': { en: 'Smart search couldn’t be loaded, so keyword search is shown.', ur: 'سمارٹ تلاش لوڈ نہیں ہو سکی، اس لیے الفاظ والی تلاش دکھائی جا رہی ہے۔' },
  'smart.retry': { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
  'smart.matched': { en: 'Matched by meaning', ur: 'مطلب سے ملا' },
  'smart.similarTitle': { en: 'Similar by meaning', ur: 'مطلب میں ملتے جلتے' },
  'smart.similarNote': { en: 'Few results had your exact words, so these are close in meaning.', ur: 'آپ کے بالکل یہی الفاظ کم نتائج میں تھے، اس لیے یہ مطلب میں قریب نتائج ہیں۔' },
} satisfies Record<string, Entry>;
