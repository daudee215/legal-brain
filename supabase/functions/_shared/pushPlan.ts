/**
 * Who gets a hearing reminder, when, and what it says. Pure functions only (no fetch, no Deno), shared by the
 * push-reminders Edge Function and tests/unit/pushPlan.test.ts.
 *
 * Each phone that switched reminders on gets at most two a day, in Pakistan time:
 *  - the evening one (from `evening_hour`, default 8 pm, until midnight): tomorrow's hearings;
 *  - the morning one (from `morning_hour`, default 7 am, until noon): today's hearings.
 * The job runs every half hour, so a run that is late or skipped is made up by the next one. `sent` remembers
 * which reminders went out, so none is sent twice; a day with no hearings sends nothing and records nothing,
 * so a hearing added later that evening is still announced.
 *
 * The message names no client and no case: only the day, how many hearings and in which courts, because phones show
 * notifications on the lock screen.
 */

export type Lang = 'en' | 'ur';
export type Slot = 'eve' | 'morn';

export interface PushRow {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
  lang: Lang;
  evening_hour: number;
  morning_hour: number;
  sent: string[];
}

/** The parts of a saved case the reminders read. */
export interface CaseLite {
  courtId?: string;
  status?: string;
  nextHearing?: string;
  hearings?: { date?: string }[];
}

export interface Due {
  slot: Slot;
  /** The hearing day, YYYY-MM-DD in Pakistan time. */
  day: string;
  /** Stored in `sent` once delivered, e.g. "2026-12-14:eve". */
  key: string;
}

/** Pakistan does not use daylight saving: UTC+5 all year. */
const PKT_MS = 5 * 3600 * 1000;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** The browsers' own push services. Anything else is refused, so the sender can't be pointed at other sites.
 *  Keep in step with the pattern in push_register (supabase/push.sql). */
export const PUSH_HOSTS = ['fcm.googleapis.com', 'android.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];

/** Is this a push address a browser could have given us (Chrome, Edge, Firefox, Safari)? */
export function isPushService(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.port !== '' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

export function pktNow(now: Date): { day: string; hour: number } {
  const t = new Date(now.getTime() + PKT_MS);
  return { day: t.toISOString().slice(0, 10), hour: t.getUTCHours() };
}

export function addDays(day: string, n: number): string {
  const t = new Date(`${day}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Seconds until midnight in Pakistan: how long a note about this evening or this morning stays true. */
export function secondsLeftToday(now: Date): number {
  return 86400 - (Math.floor((now.getTime() + PKT_MS) / 1000) % 86400);
}

/** YYYY-MM-DD in Pakistan time of an ISO instant or a bare day; '' if unreadable, whatever was saved. */
export function pktDay(iso: unknown): string {
  if (typeof iso !== 'string') return '';
  if (DAY_KEY.test(iso)) return iso;
  const t = new Date(Date.parse(iso) + PKT_MS);
  return Number.isNaN(t.getTime()) ? '' : t.toISOString().slice(0, 10);
}

/** The reminders due for this phone right now and not sent yet. */
export function dueSlots(row: Pick<PushRow, 'evening_hour' | 'morning_hour' | 'sent'>, now: Date): Due[] {
  const { day, hour } = pktNow(now);
  const sent = new Set(row.sent ?? []);
  const out: Due[] = [];
  if (hour >= row.morning_hour && hour < 12) out.push({ slot: 'morn', day, key: `${day}:morn` });
  if (hour >= row.evening_hour) {
    const tomorrow = addDays(day, 1);
    out.push({ slot: 'eve', day: tomorrow, key: `${tomorrow}:eve` });
  }
  return out.filter((d) => !sent.has(d.key));
}

/**
 * Court ids of the cases fixed for `day`, one per case: the next date, or a hearing already recorded for that day. A
 * decided or disposed case is not coming up, whatever date it still holds; one heard today is still counted today.
 * Same rule as hearingsOn() in src/lib/repo.ts.
 */
export function courtsOnDay(cases: CaseLite[], day: string, today: string): string[] {
  const out: string[] = [];
  for (const c of cases) {
    if (!c || typeof c !== 'object') continue;
    const closed = c.status === 'decided' || c.status === 'disposed';
    if (closed && day > today) continue;
    const listed = (pktDay(c.nextHearing) === day && !closed) || (Array.isArray(c.hearings) && c.hearings.some((h) => pktDay(h?.date) === day));
    if (listed) out.push(typeof c.courtId === 'string' ? c.courtId : '');
  }
  return out;
}

/** "LHC ×2 · SHC": courts in order of how many hearings, then by name. */
export function courtSummary(courtIds: string[], names: Record<string, string>): string {
  const n = new Map<string, number>();
  for (const id of courtIds) {
    const name = Object.hasOwn(names, id) ? names[id] : id ? id.toUpperCase().slice(0, 30) : '?';
    n.set(name, (n.get(name) ?? 0) + 1);
  }
  return [...n.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([name, k]) => (k > 1 ? `${name} ×${k}` : name))
    .join(' · ') + (n.size > 4 ? ' …' : '');
}

export interface Note {
  title: string;
  body: string;
  /** Same tag replaces an older notification for the same day. */
  tag: string;
  url: string;
}

const DAYS: Record<Lang, string[]> = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ur: ['اتوار', 'پیر', 'منگل', 'بدھ', 'جمعرات', 'جمعہ', 'ہفتہ'],
};
const MONTHS: Record<Lang, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ur: ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'],
};

/** 'Mon 14 Dec' or 'پیر 14 دسمبر'. */
export function dayLabel(day: string, lang: Lang): string {
  const t = new Date(`${day}T00:00:00Z`);
  return `${DAYS[lang][t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[lang][t.getUTCMonth()]}`;
}

/** The evening note gives the date and never says "Tomorrow": it may be read the next morning, when that is wrong. */
export function reminderNote(lang: Lang, due: Pick<Due, 'slot' | 'day'>, courtIds: string[], names: Record<string, string>): Note {
  const k = courtIds.length;
  const courts = courtSummary(courtIds, names);
  const url = due.slot === 'morn' ? '/app/today/' : '/app/cause-list/';
  const tag = `hearings-${due.day}`;
  if (lang === 'ur') {
    const when = `${due.slot === 'morn' ? 'آج، ' : ''}${dayLabel(due.day, 'ur')}`;
    return { title: `${when}: ${k} ${k === 1 ? 'پیشی' : 'پیشیاں'}`, body: `${courts} — فہرست کے لیے وکیل پرو کھولیں۔`, tag, url };
  }
  const when = `${due.slot === 'morn' ? 'Today, ' : ''}${dayLabel(due.day, 'en')}`;
  return { title: `${when}: ${k} ${k === 1 ? 'hearing' : 'hearings'}`, body: `${courts} — open Wakeel Pro for the list.`, tag, url };
}

export function testNote(lang: Lang): Note {
  return lang === 'ur'
    ? { title: 'وکیل پرو: یاد دہانیاں چالو ہیں', body: 'پیشی سے پہلی شام اور اسی صبح آپ کو یہاں اطلاع ملے گی۔', tag: 'test', url: '/app/account/' }
    : { title: 'Wakeel Pro: reminders are on', body: 'You will be told here the evening before a hearing and that morning.', tag: 'test', url: '/app/account/' };
}

export interface Planned {
  row: PushRow;
  due: Due;
  note: Note;
}

/**
 * Every reminder to send now. `casesFor` gives the cases a person can see: their chambers' shared cases and
 * their own private ones. When both reminders are due (a run between the evening hour and noon cannot happen,
 * so in practice only one is), the morning one comes first. Someone whose saved data cannot be read is passed to
 * `onSkip` and left out: one person's data must never cost anyone else a reminder.
 */
export function planReminders(
  rows: PushRow[],
  casesFor: (userId: string) => CaseLite[],
  names: Record<string, string>,
  now: Date,
  onSkip: (userId: string) => void = () => {},
): Planned[] {
  const out: Planned[] = [];
  for (const row of rows) {
    try {
      for (const due of dueSlots(row, now)) {
        const courts = courtsOnDay(casesFor(row.user_id), due.day, pktNow(now).day);
        if (courts.length === 0) continue;
        out.push({ row, due, note: reminderNote(row.lang === 'ur' ? 'ur' : 'en', due, courts, names) });
      }
    } catch {
      onSkip(row.user_id);
    }
  }
  return out;
}

/** `sent` after recording `key`: newest last, at most 20 kept. */
export function withSent(sent: string[], key: string): string[] {
  return [...(sent ?? []).filter((k) => k !== key), key].slice(-20);
}

/** Worth another try at the next run: no answer (0), too many requests, or a fault at the other end. */
export const temporary = (status: number) => status === 0 || status === 429 || status >= 500;

export function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** How one run went. */
export interface RunResult {
  phones: number;
  due: number;
  sent: number;
  gone: number;
  failed: number;
  /** People whose saved data could not be read. */
  skipped: string[];
  /** What the database would not give, in its own words. */
  problems: string[];
}

/** What to tell the operator about a run: '' when there is nothing to tell. No names and no case details. */
export function runNote(r: RunResult): { good: boolean; note: string } {
  const note: string[] = [];
  if (r.failed) note.push(`${r.failed} of ${r.due} reminders could not be delivered.`);
  if (r.skipped.length) note.push(`Saved cases could not be read for ${r.skipped.length}: ${r.skipped.slice(0, 3).join(', ')}.`);
  note.push(...r.problems);
  return { good: r.problems.length === 0 && (r.failed === 0 || r.sent > 0), note: note.join(' ') };
}
