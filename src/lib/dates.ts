const TZ = 'Asia/Karachi';

const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** 'YYYY-MM-DD' of an ISO instant (or a bare day key) in Pakistan time. */
export function pktDateKey(iso: string): string {
  if (DAY_KEY.test(iso)) return iso;
  return keyFmt.format(new Date(iso));
}

export function todayKey(now: Date = new Date()): string {
  return keyFmt.format(now);
}

export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

/** '23 Nov 2026' */
export function formatPk(iso: string): string {
  const [y, m, d] = pktDateKey(iso).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const MONTHS_UR = ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'];

/** '11 Dec 2026' or '11 دسمبر 2026'. */
export function formatPkIn(iso: string, lang: 'en' | 'ur'): string {
  if (lang !== 'ur') return formatPk(iso);
  const [y, m, d] = pktDateKey(iso).split('-').map(Number);
  return `${d} ${MONTHS_UR[m - 1]} ${y}`;
}

let screenLang: 'en' | 'ur' = 'en';
/** Set by the LanguageProvider whenever the app language changes. */
export function setScreenDateLang(lang: 'en' | 'ur'): void {
  screenLang = lang;
}
/** 'صبح 9:00', 'دوپہر 1:30', 'شام 5:00', 'رات 9:00' in Pakistan time; English is formatTime's '09:00 AM'. */
export function formatTimeIn(iso: string, lang: 'en' | 'ur'): string {
  if (lang !== 'ur') return formatTime(iso);
  const [h, m] = pktHhmm(iso, '09:00').split(':').map(Number);
  const part = h >= 5 && h < 12 ? 'صبح' : h >= 12 && h < 16 ? 'دوپہر' : h >= 16 && h < 19 ? 'شام' : 'رات';
  return `${part} ${h % 12 || 12}:${String(m).padStart(2, '0')}`;
}
/** A time for the screen, in the app's language (see formatDate). */
export function formatClock(iso: string): string {
  return formatTimeIn(iso, screenLang);
}

/** A date for the screen, in the app's language. PDFs, file names, exports and WhatsApp messages use formatPk
 *  (always English): their fonts and readers may not handle Urdu. */
export function formatDate(iso: string): string {
  return formatPkIn(iso, screenLang);
}

/** '09:00 AM' in Pakistan time. */
export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

/** Weekday name for a day key, e.g. 'Monday'. */
export function weekday(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

const DAYS_UR = ['اتوار', 'پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ'];
/** 'Monday' or 'پیر' for a day key. */
export function weekdayIn(key: string, lang: 'en' | 'ur'): string {
  if (lang !== 'ur') return weekday(key);
  const [y, m, d] = key.split('-').map(Number);
  return DAYS_UR[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** ISO instant for a day key + 'HH:MM' in PKT. */
export function pktIso(key: string, hhmm = '09:00'): string {
  return `${key}T${hhmm}:00+05:00`;
}

const hhmmFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
/** 'HH:MM' (24-hour) of an ISO instant in Pakistan time; a bare day key gives `fallback`. */
export function pktHhmm(iso: string, fallback = '09:00'): string {
  if (DAY_KEY.test(iso)) return fallback;
  const s = hhmmFmt.format(new Date(iso));
  return /^\d{2}:\d{2}$/.test(s) ? s.replace(/^24/, '00') : fallback;
}

const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false });
/** Hour of day (0–23) in Pakistan time. */
export function pktHour(now: Date = new Date()): number {
  return Number(hourFmt.format(now)) % 24;
}
/** 'Good morning' / 'Good afternoon' / 'Good evening' for the time in Pakistan. */
export function greeting(now: Date = new Date()): string {
  const h = pktHour(now);
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
