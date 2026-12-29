const TZ = 'Asia/Karachi';

const keyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** Shown in place of a saved date or time that cannot be read. */
const NO_DATE = '—';

/** A day in the calendar, with a four-digit year: not '2026-02-31', '20277-01-05' or '0027-01-05'. */
function realDay(key: string): boolean {
  const m = /^([1-9]\d{3})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** The last day a date box offers (also stops a fifth digit being typed in the year). */
export const LAST_DAY = '2100-12-31';

/**
 * The one check for a date about to be saved: a bare day key or a full ISO instant, on a real calendar day,
 * with a year that makes sense for a case (1900 to 2100).
 */
export function isRealDate(iso: string | undefined): boolean {
  if (!iso) return false;
  const day = iso.slice(0, 10);
  if (!realDay(day) || day < '1900-01-01' || day > LAST_DAY) return false;
  return iso.length === 10 || (iso[10] === 'T' && !Number.isNaN(Date.parse(iso)));
}

/** 'YYYY-MM-DD' of an ISO instant (or a bare day key) in Pakistan time; '' when it cannot be read as a date. */
export function pktDateKey(iso: string): string {
  if (DAY_KEY.test(iso)) return realDay(iso) ? iso : '';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const key = keyFmt.format(t);
  return realDay(key) ? key : '';
}

export function todayKey(now: Date = new Date()): string {
  return keyFmt.format(now);
}

export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return Number.isNaN(dt.getTime()) ? '' : dt.toISOString().slice(0, 10);
}

/** '23 Nov 2026', or '—' for a date that cannot be read. */
export function formatPk(iso: string): string {
  const key = pktDateKey(iso);
  if (!key) return NO_DATE;
  const [y, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const MONTHS_UR = ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'];

/** '11 Dec 2026' or '11 دسمبر 2026'. */
export function formatPkIn(iso: string, lang: 'en' | 'ur'): string {
  const key = pktDateKey(iso);
  if (lang !== 'ur' || !key) return formatPk(iso);
  const [y, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS_UR[m - 1]} ${y}`;
}

let screenLang: 'en' | 'ur' = 'en';
/** Set by the LanguageProvider whenever the app language changes. */
export function setScreenDateLang(lang: 'en' | 'ur'): void {
  screenLang = lang;
}
/** 'صبح 9:00', 'دوپہر 1:30', 'شام 5:00', 'رات 9:00' in Pakistan time; English is formatTime's '09:00 AM'. */
export function formatTimeIn(iso: string, lang: 'en' | 'ur'): string {
  if (lang !== 'ur' || !pktDateKey(iso)) return formatTime(iso);
  const [h, m] = pktHhmm(iso, '09:00').split(':').map(Number);
  const part = h >= 5 && h < 12 ? 'صبح' : h >= 12 && h < 16 ? 'دوپہر' : h >= 16 && h < 19 ? 'شام' : 'رات';
  return `${part} ${h % 12 || 12}:${String(m).padStart(2, '0')}`;
}
/** A time for the screen, in the app's language (see formatDate). */
export function formatClock(iso: string): string {
  return formatTimeIn(iso, screenLang);
}

/** Invisible: keeps an Urdu date in its own right-to-left order when it follows English text ("Khan v. Bilal · 29 …"). */
const RLM = '\u200F';

/** A date for the screen, in the app's language. PDFs, file names, exports and WhatsApp messages use formatPk
 *  (always English): their fonts and readers may not handle Urdu. */
export function formatDate(iso: string): string {
  const s = formatPkIn(iso, screenLang);
  return screenLang === 'ur' && s !== NO_DATE ? RLM + s : s;
}

/** '09:00 AM' in Pakistan time, or '—' for a time that cannot be read. */
export function formatTime(iso: string): string {
  return pktDateKey(iso) ? timeFmt.format(new Date(iso)) : NO_DATE;
}

/** Weekday name for a day key, e.g. 'Monday'; '' when the key cannot be read. */
export function weekday(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

const DAYS_UR = ['اتوار', 'پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ'];
/** 'Monday' or 'پیر' for a day key. */
export function weekdayIn(key: string, lang: 'en' | 'ur'): string {
  if (lang !== 'ur') return weekday(key);
  const [y, m, d] = key.split('-').map(Number);
  return DAYS_UR[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '';
}

export const isSunday = (key: string): boolean => weekday(key) === 'Sunday';
/** Courts do not sit on Sunday: a day key that is a Sunday becomes the Monday after it. */
export const skipSunday = (key: string): string => (isSunday(key) ? addDays(key, 1) : key);

/** A day key for the screen with its weekday: 'Mon, 18 Jan 2027' or 'پیر، 18 جنوری 2027'. */
export function formatDayDate(key: string): string {
  const day = pktDateKey(key) && weekdayIn(key, screenLang);
  if (!day) return formatDate(key);
  return screenLang === 'ur' ? `${RLM}${day}، ${formatPkIn(key, 'ur')}` : `${day.slice(0, 3)}, ${formatPk(key)}`;
}

/** ISO instant for a day key + 'HH:MM' in PKT. */
export function pktIso(key: string, hhmm = '09:00'): string {
  return `${key}T${hhmm}:00+05:00`;
}

const hhmmFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
/** 'HH:MM' (24-hour) of an ISO instant in Pakistan time; a bare day key gives `fallback`. */
export function pktHhmm(iso: string, fallback = '09:00'): string {
  if (DAY_KEY.test(iso) || !pktDateKey(iso)) return fallback;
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
