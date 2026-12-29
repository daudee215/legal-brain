/**
 * The date a judgment was decided, read from how the judgment ends: "Announced in open Court on 30.12.2021",
 * "Islamabad, the 22nd of August, 2023" or "Lahore 20.03.2014". The last lines often name the date of the order under
 * appeal as well, so a date is taken only where a court signs one, and never when it is earlier than the hearing or the
 * year the case was filed.
 */
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** "August", "AUGUST", "Aug": in capitals or with one, since the patterns below keep the letter case ("Announced"). */
const MONTH = `(?:${MONTHS.flatMap((m) => [m[0].toUpperCase() + m.slice(1), m.toUpperCase(), m, m[0].toUpperCase() + m.slice(1, 3)]).join('|')})\\b`;
const pad = (n) => String(n).padStart(2, '0');

/** One date, as the courts write it: "10.05.2016", "10/05/2016", "10th day of May, 2016", "May 10, 2016". */
const DATE = String.raw`(?<!\d)(?:\d{1,2}\s?[./-]\s?\d{1,2}\s?[./-]\s?\d{4}|\d{1,2}\s?(?:st|nd|rd|th|ST|ND|RD|TH)?[\s_]*(?:day\s+)?(?:of\s+)?${MONTH}\.?[\s_]*,?\s*\d{4}|${MONTH}\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*|\s+)\d{4})(?!\d)`;
const CITY = String.raw`(?:ISLAMABAD|LAHORE|KARACHI|PESHAWAR|QUETTA|[Ii]slamabad|[Ll]ahore|[Kk]arachi|[Pp]eshawar|[Qq]uetta)`;

function ymd(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  const real = y >= 1947 && m >= 1 && m <= 12 && date.getUTCDate() === d && date.getTime() <= Date.now();
  return real ? `${y}-${pad(m)}-${pad(d)}` : '';
}

/** Every date in a piece of text, in the order written, as "2016-05-10"; a day or month that cannot be is left out. */
export function datesIn(text) {
  return [...String(text ?? '').matchAll(new RegExp(DATE, 'g'))].map(([s]) => readDate(s)).filter(Boolean);
}
function readDate(s) {
  const n = s.match(/(\d{1,2})\s?[./-]\s?(\d{1,2})\s?[./-]\s?(\d{4})/);
  if (n) return ymd(+n[3], +n[2], +n[1]);
  const [, word] = s.match(new RegExp(`(${MONTH})`)) ?? [];
  if (!word) return '';
  const numbers = s.match(/\d+/g).map(Number);
  return ymd(numbers[1], MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().slice(0, 3))) + 1, numbers[0]);
}

/** The heading and the last lines of a judgment as stored, for dateDecided(). */
export const endsOf = (header, body) => [`${header.join(' ')} ${body.slice(0, 3).join(' ').slice(0, 300)}`, body.join(' ').slice(-600)];

/** The year a case was filed, from its file name ("C.A._653_2014.pdf") or our id, or 0. */
export const filingYear = ({ file, id, caseNo = '' }) => {
  const [, no, named] = String(file ?? '').match(/(\d+)[^_\d]*_(\d{4})\b/) ?? [];
  // The file name may have the year wrong ("C.M.A.2134_2017.pdf" is C.M.A. No. 2134 of 2007): the judgment's own number is right.
  const own = named && String(caseNo ?? '').match(new RegExp(`\\b${no}\\b[^/a-z]{0,40}?\\s+of\\s+(\\d{4})\\b`, 'i'))?.[1];
  const year = Math.min(Number(own ?? Infinity), Number(named ?? String(id ?? '').match(/-(\d{4})(?:-v\d+)?$/)?.[1] ?? 0));
  return year >= 1947 && year <= new Date().getUTCFullYear() ? year : 0;
};

/** The last hearing date in the heading ("Date of hearing: 21, 22, 28.02.2017 and 01.03.2017"), or ''. */
export function hearingDate(head) {
  const at = String(head).search(/\bda[tl]es?\s+of\s+hearings?\b|\bheard\s+on\b/i);
  if (at < 0) return '';
  // A scan prints "18.11,2021" and "12.052022", or the date after the list of counsel: "… ASC. 31.03.2022. (Judgment Reserved) JUDGMENT".
  const rest = head.slice(at).replace(/(?<!\d)(\d{1,2})[.,](\d{2})[.,]?(\d{4})(?!\d)/g, '$1.$2.$3');
  const last = rest.match(new RegExp(String.raw`(${DATE})[\s.]*(?:\([^)]{0,20}\)\s*)?(?:JUDGMENT|Judgment|ORDER)\b`))?.[1];
  return datesIn(rest.slice(0, 130)).sort().at(-1) ?? datesIn(last)[0] ?? '';
}

const NOTE = '(?:ANNOUNCED|Announced|PRONOUNCED|Pronounced)\\b';
// "Islamabad, the 22nd of August, 2023", "ISLAMABAD J. 10.02.2015", "Islamabad/23.10.2020".
const SIGNED = String.raw`${CITY}\b(?!\s+(?:High|Bench|in|on|by|dated)\b)(?:[\s,./:-]|the\b|THE\b|The\b|C?J\b|JUDGE\b|Judge\b|Chief Justice\b|CHIEF JUSTICE\b|Dated?\b|Bench-?[IVX]*\b){0,14}`;
const ANNOUNCED = String.raw`${NOTE}[^;\d]{0,70}?`;
/** An announcement whose date was left blank, or cannot be read: "Announced in open Court at Islamabad on ________". */
const BLANK = new RegExp(String.raw`${NOTE}[^;]{0,60}(?:\bon\b|\bON\b|\bOn\b|_{3,}|…)(?!.{0,45}?${DATE})`, 's');

/**
 * @param {string} head  the heading, down to the word JUDGMENT or ORDER
 * @param {string} tail  the last lines (about 600 characters)
 * @param {number} filed the year the case was filed, or 0
 * @returns {{ date: string, dateKnown: boolean }} the day; or only the year ("2021-01-01", false) when the judgment gives
 *   no day that can be right; or no date at all
 */
export function dateDecided(head, tail, filed = 0) {
  const heard = hearingDate(head);
  const from = Math.max(filed || 0, heard ? +heard.slice(0, 4) : 0);
  const right = (date) => date && (!heard || date >= heard) && +date.slice(0, 4) >= from;
  const last = (where) => [...tail.matchAll(new RegExp(where + DATE, 'g'))].map((m) => datesIn(m[0]).at(-1)).filter(right).at(-1);
  const announced = last(ANNOUNCED);
  if (announced) return { date: announced, dateKnown: true };
  const stated = datesIn(head.match(/\bdate\s+of\s+(?:decision|announcement)\b.{0,40}/i)?.[0]).find(right);
  if (stated) return { date: stated, dateKnown: true };
  const signed = last(SIGNED) ?? last(String.raw`\b(?:JUDGE|Judge|J\.)\s+Dated\s*:?\s*`);
  const blank = BLANK.test(tail);
  if (signed && !blank) return { date: signed, dateKnown: true };
  // The hearing date alone is not enough, since one judgment in seven is announced later: only when the ending bears it
  // out, in words ("our short order of even date") or in what can be read of its date ("the 271h of September, 2022").
  const end = tail.slice(-200);
  const month = heard && MONTHS[+heard.slice(5, 7) - 1];
  const sameMonth = heard && (new RegExp(`${month}[\\s,.]*${heard.slice(0, 4)}`, 'i').test(end) || end.replace(/[\s_]/g, '').includes(`${heard.slice(5, 7)}.${heard.slice(0, 4)}`));
  const contradicted = new RegExp(SIGNED + DATE).test(tail);
  if (heard && !blank && !contradicted && from === +heard.slice(0, 4) && (sameMonth || /\beven date\b/i.test(end))) return { date: heard, dateKnown: true };
  const years = [...tail.matchAll(new RegExp(`(?:${NOTE}|${CITY})[^;]{0,50}?((?:19|20)\\d{2})(?!\\d)`, 'g'))].map((m) => +m[1]);
  // A judge's separate opinion: "the reasons for my short order dated 17.01.2019".
  const short = last(String.raw`\b[Ss]hort [Oo]rder dated\s+`);
  if (short) years.unshift(+short.slice(0, 4));
  if (!years.length) years.push(...[...tail.slice(-60).matchAll(/(?<!\d)20\d{2}(?!\d)/g)].map(Number));
  const year = years.filter((y) => y >= from && y <= new Date().getUTCFullYear()).at(-1) ?? from;
  return year ? { date: `${year}-01-01`, dateKnown: false } : { date: '', dateKnown: false };
}
