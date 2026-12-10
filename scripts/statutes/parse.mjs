/**
 * Parsers for the official statute indexes (no network here, so they are unit-tested on saved pages).
 *
 * Each parser turns one listing page into rows of
 *   { title, year, kind, no?, date?, dept?, url, pdf?, repealed? }
 * where `url` is the law's own page on the official site and `pdf` the official PDF when the listing gives it.
 */

const ENTITIES = { amp: '&', apos: "'", quot: '"', nbsp: ' ', lt: '<', gt: '>', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
    if (!code.startsWith('#')) return ENTITIES[code.toLowerCase()] ?? entity;
    const value = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : entity;
  });
}

/** Visible text of an HTML fragment, whitespace collapsed. */
export function textOf(html) {
  return decodeEntities(html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** "(Repealed by …)" or "(Repeal by …)" after a title; "(Repeal) Ordinance" is a repealing law, not a repealed one. */
const REPEALED = /\(\s*(?:repealed\b|repeal\s+by\b)/i;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n) => String(n).padStart(2, '0');
const validYmd = (y, m, d) => y >= 1800 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
const ymd = (y, m, d) => (validYmd(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : undefined);

/**
 * The date formats the official sites use, to YYYY-MM-DD:
 * "February 17 1975", "Mon Aug 02 ,2010", "Wed Apr 20, 2005", "05-Jan-2015", "15-09-2025" (day first),
 * "5/20/2015 12:00:00 AM" (month first, ASP.NET). Anything else gives undefined.
 */
export function parseDate(raw) {
  const s = (raw ?? '').trim();
  let m = s.match(/\b(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s,]+(\d{4})\b/);
  if (m && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) return ymd(+m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]);
  m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(\d{4})\b/);
  if (m && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) return ymd(+m[3], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2]);
  m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) return ymd(+m[3], +m[1], +m[2]);
  m = s.match(/\b(\d{1,2})[-.](\d{1,2})[-.](\d{4})\b/);
  if (m) return ymd(+m[3], +m[2], +m[1]);
  m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  return undefined;
}

/** The year in a title ("…Act, 1975", "…ACT 2010", "Ordinance 1961(Repealed by … of 2002)" → 1961). */
export function yearOf(title, fallback) {
  const head = title.split(REPEALED)[0];
  const years = [...head.matchAll(/(?:^|[^\d])(1[89]\d\d|20\d\d)(?!\d)/g)].map((m) => +m[1]);
  return years.length ? years[years.length - 1] : fallback;
}

const KINDS = [
  ['Ordinance', /\bordinance\b/i],
  ['Order', /\border\b/i],
  ['Regulation', /\bregulations?\b/i],
  ['Rules', /\brules\b/i],
  ['Code', /\bcode\b/i],
  ['Act', /\bacts?\b/i],
];

/** Act, Ordinance, Order, Regulation, Rules or Code — the word nearest the end of the title wins. */
export function kindOf(title, fallback = 'Act') {
  const head = title.split(REPEALED)[0];
  let best = { at: -1, kind: fallback };
  for (const [kind, re] of KINDS) {
    const all = [...head.matchAll(new RegExp(re.source, 'gi'))];
    const at = all.length ? all[all.length - 1].index : -1;
    if (at > best.at) best = { at, kind };
  }
  return best.kind;
}

const SMALL = new Set(['of', 'and', 'the', 'in', 'for', 'to', 'on', 'by', 'at', 'or', 'as', 'with', 'from', 'into', 'under', 'an', 'a']);
const ROMAN = /^(?=[MDCLXVI])M*(C[MD]|D?C{0,3})(X[CL]|L?X{0,3})(I[XV]|V?I{0,3})$/;

/** "THE SINDH CIVIL SERVANTS ACT, 1973" → "The Sindh Civil Servants Act, 1973"; mixed-case titles are kept as written. */
export function tidyCase(title) {
  const letters = title.replace(/[^A-Za-z]/g, '');
  const upper = letters.replace(/[^A-Z]/g, '').length;
  if (!letters || upper / letters.length < 0.8) return title;
  let first = true;
  return title.replace(/[A-Za-z][A-Za-z’']*/g, (word) => {
    const low = word.toLowerCase();
    const isFirst = first;
    first = false;
    if (ROMAN.test(word) && word.length > 1) return word;
    // initialisms with no vowel ("KMC", "SBP") stay in capitals
    if (word.length >= 2 && word.length <= 5 && !/[AEIOUY]/.test(word)) return word;
    if (!isFirst && SMALL.has(low)) return low;
    return low.charAt(0).toUpperCase() + low.slice(1);
  });
}

/** Spacing and punctuation the sites get wrong: "( MEDICAL AID )", "ACT 2014 Act, 2015", trailing dots and file extensions. */
export function cleanTitle(raw) {
  let t = textOf(raw)
    .replace(/\.(docx?|pdf)\b/gi, '')
    .replace(/^\d{1,3}\s*[.)-]\s+(?=[A-Za-z])/, '')
    // a review status, not part of the name
    .replace(/\s*\(\s*under review\s*\)/gi, '')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+,/g, ',')
    .replace(/,(?=\S)/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .replace(/[.,;:\s]+$/, '');
  return tidyCase(t);
}

const absolute = (href, base) => new URL(decodeEntities(href.trim()), base).href;
const isRepealed = (title) => REPEALED.test(title);

/**
 * @typedef {{ title: string, year: number, kind: string, no?: string, date?: string, dept?: string, url: string, pdf?: string, repealed?: boolean }} StatuteRow
 */

/** @returns {StatuteRow} */
function row({ title, year, kind, no, date, dept, url, pdf }) {
  /** @type {StatuteRow} */
  const out = { title, year, kind, url };
  if (no) out.no = no;
  if (date) out.date = date;
  if (dept) out.dept = dept;
  if (pdf) out.pdf = pdf;
  if (isRepealed(title)) out.repealed = true;
  return out;
}

/* ------------------------------------------------ Pakistan Code ------------------------------------------------ */

export const PAKISTAN_CODE_BASE = 'https://pakistancode.gov.pk/english/';

/** One letter of "Laws in Alphabetical Order" (LGu0xAD?alp=A&page=1&action=inactive). */
export function parsePakistanCode(html) {
  const out = [];
  const parts = html.split(/<div class='accordion-section-title'/i).slice(1);
  for (const part of parts) {
    const a = part.match(/<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const title = cleanTitle(a[2]);
    if (!title) continue;
    const content = part.match(/accordion-section-content'[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? '';
    const bits = textOf(content.replace(/<ahref[\s\S]*$/i, '')).split('|').map((b) => b.trim()).filter(Boolean);
    const no = bits.find((b) => /\bof\s+\d{4}\b/i.test(b) && !/promulgation/i.test(b));
    const date = parseDate(bits.find((b) => /promulgation date/i.test(b))?.replace(/promulgation date:?/i, '') ?? '');
    const dept = bits[0] && !/promulgation|\bof\s+\d{4}\b|archive/i.test(bits[0]) ? bits[0] : undefined;
    const year = yearOf(title, date ? +date.slice(0, 4) : undefined);
    if (!year) continue;
    out.push(row({ title, year, kind: kindOf(title), no, date, dept, url: absolute(a[1], PAKISTAN_CODE_BASE) }));
  }
  return out;
}

/** The official PDF linked from a law's own Pakistan Code page, if any. */
export function pakistanCodePdf(html) {
  const m = html.match(/href="(https?:\/\/(?:www\.)?pakistancode\.gov\.pk\/pdffiles\/[^"]+\.pdf)"/i);
  return m ? m[1] : undefined;
}

/* ---------------------------------------------------- Sindh ---------------------------------------------------- */

export const SINDH_BASE = 'https://sindhlaws.gov.pk/';

/** Years listed on Chrono.aspx?pg=ACT (or ORDINANCE). */
export function parseSindhYears(html, kind) {
  const re = new RegExp(`SindhGazetteDetail\\.aspx\\?X=${kind}&(?:amp;)?Year=(\\d{4})`, 'gi');
  return [...new Set([...html.matchAll(re)].map((m) => +m[1]))].sort((a, b) => b - a);
}

/** One year of the Sindh Code (SindhGazetteDetail.aspx?X=ACT&Year=2015). */
export function parseSindhYear(html, kind, year) {
  const block = html.match(new RegExp(`id="ContentPlaceHolder1_DV${kind}"[^>]*>([\\s\\S]*?)</table>`, 'i'))?.[1] ?? '';
  const out = [];
  for (const tr of block.matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
    if (cells.length < 3) continue;
    const ids = [...tr[1].matchAll(/LawDocument\.aspx\?PubID=([A-Z0-9-]+)&(?:amp;)?Lang=(EN|UR|SD)/gi)].map((m) => ({ id: m[1], lang: m[2].toUpperCase() }));
    if (!ids.length) continue;
    const title = cleanTitle(cells[1]);
    if (!title) continue;
    const en = ids.find((x) => x.lang === 'EN');
    const main = en ?? ids[0];
    const roman = textOf(cells[0]);
    const date = parseDate(textOf(cells[cells.length - 1]));
    out.push(
      row({
        title,
        year: yearOf(title, year),
        kind: kind === 'ORDINANCE' ? 'Ordinance' : kindOf(title),
        no: roman && ROMAN.test(roman) ? `${kind === 'ORDINANCE' ? 'Ordinance' : 'Act'} ${roman} of ${year}` : undefined,
        date,
        url: `${SINDH_BASE}LawDocument.aspx?PubID=${main.id}&Lang=${main.lang}`,
        // the site's own alphabetical list links the English text as Setup/Publications_SindhCode/<PubID>.pdf
        pdf: en ? `${SINDH_BASE}Setup/Publications_SindhCode/${en.id}.pdf` : undefined,
      }),
    );
  }
  return out;
}

/* ------------------------------------------ KP Code and Punjab Code ------------------------------------------ */

export const KP_BASE = 'https://kpcode.kp.gov.pk/';
export const PUNJAB_BASE = 'https://punjabcode.punjab.gov.pk/';

/**
 * The "artlist / artdets" listing both the KP Code and the Punjab Code use:
 *   <div class="artlist"><a href="…/lawDetails/1615">TITLE</a></div>
 *   <div class="artdets">Department | ACT NO. XXIII OF 2025 | Promulgation Date: 15-09-2025 | Year:2025</div>
 */
export function parseArtList(html, base) {
  const out = [];
  const parts = html.split(/<div class="artlist"\s*>/i).slice(1);
  for (const part of parts) {
    const a = part.match(/<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const title = cleanTitle(a[2]);
    if (!title) continue;
    const dets = part.match(/<div class="artdets"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? '';
    const bits = textOf(dets).split('|').map((b) => b.trim()).filter(Boolean);
    const no = bits.find((b) => /\bof\s+\d{4}\b/i.test(b) && !/promulgation|year:/i.test(b));
    const date = parseDate(bits.find((b) => /promulgation date/i.test(b))?.replace(/promulgation date:?/i, '') ?? '');
    const listedYear = Number(bits.find((b) => /^year:/i.test(b))?.replace(/^year:\s*/i, '')) || undefined;
    const dept = bits[0] && !/promulgation|\bof\s+\d{4}\b|year:|views:|status:/i.test(bits[0]) ? bits[0] : undefined;
    const year = yearOf(title, listedYear ?? (date ? +date.slice(0, 4) : undefined));
    if (!year) continue;
    out.push(row({ title, year, kind: kindOf(title), no: no ? tidyNo(no) : undefined, date, dept, url: absolute(a[1], base) }));
  }
  return out;
}

/** "ACT NO. XXIII OF 2025" → "Act No. XXIII of 2025". */
function tidyNo(no) {
  return no
    .replace(/\s+/g, ' ')
    .replace(/^\(|\)$/g, '')
    .replace(/\b(ACT|ORDINANCE|NO|OF|BALOCHISTAN|BALN|PUNJAB|SINDH|KHYBER PAKHTUNKHWA|NWFP|REGULATION|ORDER)\b/g, (w) => w.charAt(0) + w.slice(1).toLowerCase())
    .replace(/\bOf\b/g, 'of')
    .trim();
}

/** The official PDF linked from a KP Code law page (homepage/lawDetails/<id>). */
export function kpPdf(html) {
  const m = html.match(/href="(https?:\/\/kpcode\.kp\.gov\.pk\/uploads\/[^"]+\.pdf)"/i);
  return m ? m[1] : undefined;
}

/** The official PDF linked from a Punjab Code law page (en/show_article/<id>): uploads/articles/<NAME>.doc.pdf. */
export function punjabPdf(html) {
  const m = html.match(/href="(https?:\/\/punjabcode\.punjab\.gov\.pk\/uploads\/articles\/[^"]+\.pdf)"/i);
  return m ? m[1] : undefined;
}

/* ------------------------------------------------- Balochistan ------------------------------------------------- */

export const BALOCHISTAN_BASE = 'https://balochistancode.gob.pk/';

/**
 * laws_rules.aspx?wise=alphabetical&opento=1 carries the whole list in a hidden field (`datafield`), as escaped
 * HTML with one `<div class="doclist">` per law, separated by "@".
 */
export function parseBalochistan(html) {
  const field = html.match(/id="datafield"\s+value="([^"]*)"/i)?.[1];
  if (!field) return [];
  const inner = decodeEntities(field);
  const out = [];
  for (const item of inner.split(/<div class="doclist">/i).slice(1)) {
    const a = item.match(/<a\s+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const small = textOf(item.match(/<small>([\s\S]*?)<\/small>/i)?.[1] ?? '');
    const bits = small.split('|').map((b) => b.trim());
    const listedYear = Number(textOf(a[2]).match(/,\s*(\d{4})\s*$/)?.[1]) || undefined;
    const title = cleanTitle(textOf(a[2]).replace(/\s*,\s*\d{4}\s*$/, ''));
    if (!title) continue;
    let no = bits.find((b) => /\bof\s+\d{4}\b/i.test(b) && !/promulgation/i.test(b));
    // "(Baln Act XXII of 2014) of 2014" and "Act II of 2005 of 2005" carry the year twice
    if (no) no = tidyNo(no.replace(/\s+of\s+(\d{4})\s*$/i, (m0, y, at, s) => (s.slice(0, at).includes(y) ? '' : m0)).replace(/[()]/g, ''));
    const date = parseDate(bits.find((b) => /promulgation date/i.test(b))?.replace(/promulgation date:?/i, '') ?? '');
    const year = yearOf(title, listedYear ?? (date ? +date.slice(0, 4) : undefined));
    if (!year) continue;
    out.push(row({ title, year, kind: kindOf(title), no, date, url: absolute(a[1], BALOCHISTAN_BASE) }));
  }
  return out;
}

/** The official PDF behind a Balochistan Code document page (Document.aspx?wise=opendoc…). */
export function balochistanPdf(html) {
  const m = html.match(/(https?:\/\/balochistancode\.gob\.pk\/lawdir\/[^"'\s]+\.pdf)/i);
  return m ? m[1].replace(/^http:/, 'https:') : undefined;
}

/* --------------------------------------------------- shared --------------------------------------------------- */

const slug = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
    .replace(/-$/, '');

/**
 * Stable ids (`<province>-<title slug>`, plus `-2`, `-3` for repeats), duplicates (same official page) dropped,
 * sorted by title then year.
 */
export function finalise(rows, prefix) {
  const seen = new Set();
  const ids = new Map();
  const out = [];
  for (const r of [...rows].sort((a, b) => a.title.localeCompare(b.title) || a.year - b.year || a.url.localeCompare(b.url))) {
    if (seen.has(r.url)) continue;
    seen.add(r.url);
    let base = `${prefix}-${slug(r.title)}`;
    if (!new RegExp(`-${r.year}$`).test(base)) base += `-${r.year}`;
    const n = (ids.get(base) ?? 0) + 1;
    ids.set(base, n);
    out.push({ id: n === 1 ? base : `${base}-${n}`, ...r });
  }
  return out;
}
