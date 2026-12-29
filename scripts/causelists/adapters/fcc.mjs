/**
 * Federal Constitutional Court of Pakistan — weekly and supplementary cause lists.
 *
 * The court's site (a single-page app) reads its publications from a public JSON API:
 *   GET https://fccp.gov.pk/api/public/site/publications/cause_list
 *     → { items: [{ body: { title, stationName, issuedAt }, listedAt, files: [{ sha256, contentType }] }, …] }
 * newest first. Titles carry the days a list covers: "FINAL_CAUSE_LIST_NO. 47 (30.11.2026 TO 04.12.2026)",
 * "SUPPLEMENTARY_CAUSE_LIST_NO. 281 (01.12.2026)", "FINAL_CAUSE_LIST_NO. 46_REVISED (25.11.2026)".
 * Each PDF is served from GET /api/public/site/files/<sha256> (small: 3–150 KB, real text layer).
 * robots.txt: checked 2026-11-29 — fccp.gov.pk answers /robots.txt with the app's HTML page, i.e. no rules;
 * politeFetch() re-checks on every run.
 *
 * The PDF is a four-column table (Sr. | case no. | parties | advocates) under "BENCH - I" headers (judges listed
 * beside the first one) and day headings ("Monday, 30-Nov-2026"); a weekly list covers five days. Clubbed cases
 * are anchored "and (2)", "and (3)" in the serial column and keep their main case's serial. A case column that
 * reads "M.A.5014/2026 IN" / "M.A.790/2026" (an application in a main case) gives an entry for both numbers,
 * so a diary that only has the main case still finds it. Advocate names are not kept.
 */
import { log, politeFetch, squashSpaces } from '../lib/common.mjs';
import { pdfItems } from '../lib/pdf.mjs';

const ORIGIN = 'https://fccp.gov.pk';
const LIST_API = `${ORIGIN}/api/public/site/publications/cause_list`;
const PAGE_URL = 'https://www.fccp.gov.pk/cause-list';
const MONTHS = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };

/** "30.11.2026" → "2026-11-30" */
const dotted = (s) => {
  const [d, m, y] = s.split('.');
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
};

/**
 * What a listing title says about a list: the days it covers, and which list it is (so a REVISED list can replace
 * the original for its days).
 */
export function fccTitleInfo(title) {
  const t = String(title ?? '').replace(/_/g, ' ');
  const kind = /SUPPLEMENTARY/i.test(t) ? 'supp' : 'final';
  const number = /NO\.?\s*([0-9]+(?:-[A-Z])?)/i.exec(t)?.[1]?.toUpperCase() ?? t;
  const range = /(\d{1,2}\.\d{1,2}\.\d{4})\s*TO\s*(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(t);
  if (range) {
    const from = dotted(range[1]);
    let to = dotted(range[2]);
    // A week over New Year printed with the old year twice: "30.12.2026 TO 01.01.2026".
    if (to < from && from.slice(5, 7) === '12' && to.slice(5, 7) === '01') to = `${Number(to.slice(0, 4)) + 1}${to.slice(4)}`;
    return { kind, number, from, to };
  }
  const days = [...t.matchAll(/\b(\d{1,2}\.\d{1,2}\.\d{4})\b/g)].map((m) => dotted(m[1])).sort();
  return days.length ? { kind, number, from: days[0], to: days.at(-1) } : null;
}

/**
 * The PDFs worth reading for `date`: every list whose title covers that day; when a list was re-issued
 * ("REVISED") only the newest issue of it is kept. An answer that cannot be read throws: it is not "no list".
 * @returns {{ url: string, title: string, station: string }[]}
 */
export function fccPdfsFor(listing, date) {
  const items = (typeof listing === 'string' ? JSON.parse(listing) : listing)?.items;
  if (!Array.isArray(items) || (items.length && !items.some((it) => fccTitleInfo(it?.body?.title)))) throw new Error('the list of publications could not be read');
  const best = new Map();
  for (const it of items) {
    const info = fccTitleInfo(it?.body?.title);
    const file = (it?.files ?? []).find((f) => /pdf/i.test(f?.contentType ?? '') && /^[0-9a-f]{64}$/.test(f?.sha256 ?? ''));
    if (!info || !file || date < info.from || date > info.to) continue;
    const station = squashSpaces(it.body.stationName) || 'Islamabad';
    const key = `${station}|${info.kind}|${info.number}`;
    const prev = best.get(key);
    if (prev && prev.listedAt >= (it.listedAt ?? '')) continue;
    best.set(key, { listedAt: it.listedAt ?? '', url: `${ORIGIN}/api/public/site/files/${file.sha256}`, title: squashSpaces(it.body.title), station });
  }
  return [...best.values()].sort((a, b) => a.listedAt.localeCompare(b.listedAt)).map(({ url, title, station }) => ({ url, title, station }));
}

const SERIAL = /^\d{1,4}$/;
const CLUBBED = /^and\s*\(\d{1,3}\)$/i;
const DAY = /^[A-Z][a-z]+day,\s*(\d{1,2})-([A-Za-z]{3})-(\d{4})$/;
// "BENCH - I" …; a registry with one bench prints just "BENCH -".
const BENCH = /^(?:SPECIAL\s+)?BENCH(?:\s*-\s*[IVXL]*)?$/i;
/** A case-column line that is only a case number: "C.P.L.A.421-L/2021", "M.A.5014/2026 IN", "& C.M.A.4682/2012". */
const CASE_LINE = /^(?:&\s*)?((?:[A-Za-z]{1,8}\.?\s?){1,6}?)\s*(\d{1,6}(?:\s*-\s*[A-Za-z]{1,2})?)\s*\/\s*((?:19|20)\d{2})(?:\s+in)?$/i;
const SERIAL_COL_MAX = 60;
const CASE_COL_MAX = 215;
const PARTY_COL_MAX = 375;
const HEADER_Y = 905;
const RIGHT_X = 450;

function dayKey(m) {
  const mm = MONTHS[m[2].toLowerCase()];
  return mm ? `${m[3]}-${mm}-${m[1].padStart(2, '0')}` : undefined;
}

/** "C.P.L.A.421-L/2021" → "C.P.L.A. 421-L/2021" (same shape as the other courts' entries). */
export function fccCaseNo(line) {
  const m = CASE_LINE.exec(squashSpaces(line));
  if (!m) return null;
  const type = m[1].replace(/\s+/g, '').replace(/\.?$/, '.');
  if (type.replace(/[^A-Za-z]/g, '').length < 1) return null;
  return `${type} ${m[2].replace(/\s+/g, '').toUpperCase()}/${m[3]}`;
}

function cleanParties(parts) {
  return squashSpaces(parts.join(' ').replace(/\s+(?:v\.?|vs\.?|v\/s)\s+/gi, ' v. ')).slice(0, 160);
}

/**
 * Entries (with the day each is fixed for) from the positioned text of every page of one list.
 * @param {{ x: number, y: number, s: string }[][]} pages
 * @param {{ station?: string }} [opt]
 * @returns {(import('../lib/common.mjs').Entry & { day?: string })[]}
 */
export function parseFccPages(pages, { station = 'Islamabad' } = {}) {
  const entries = [];
  const judges = new Map();
  let day;
  let srNo;
  for (const items of pages) {
    const txt = (i) => squashSpaces(i.s);
    // Page header (top right): bench label and the day.
    const headLabel = items.find((i) => i.x >= RIGHT_X && i.y >= 860 && BENCH.test(txt(i)));
    const headDay = items.map((i) => (i.x >= RIGHT_X && i.y >= 860 ? DAY.exec(txt(i)) : null)).find(Boolean);
    const label = headLabel ? txt(headLabel).toUpperCase().replace(/\s*-\s*$/, '').replace(/\s*-\s*/, ' - ') : undefined;

    // A bench block ("BENCH - I   JUSTICE …, CHIEF JUSTICE / JUSTICE …") names the judges for that label.
    const leftLabels = items.filter((i) => i.x < SERIAL_COL_MAX && BENCH.test(txt(i)));
    if (leftLabels.length && label) {
      const top = Math.max(...leftLabels.map((i) => i.y)) + 3;
      const names = items
        .filter((i) => i.x >= 100 && i.x < RIGHT_X && i.y <= top && i.y > top - 80 && /^JUSTICE\b/i.test(txt(i)))
        .sort((a, b) => b.y - a.y)
        .map(txt);
      if (names.length) judges.set(label, names);
    }

    const dayHeads = items
      .filter((i) => i.x >= SERIAL_COL_MAX && i.x < 100 && DAY.test(txt(i)))
      .map((i) => ({ y: i.y, day: dayKey(DAY.exec(txt(i))) }))
      .sort((a, b) => b.y - a.y);
    const anchors = items.filter((i) => i.x < SERIAL_COL_MAX && (SERIAL.test(txt(i)) || CLUBBED.test(txt(i)))).sort((a, b) => b.y - a.y);
    const bounds = [...items.filter((i) => i.x < SERIAL_COL_MAX && i.y < HEADER_Y).map((i) => i.y), ...dayHeads.map((d) => d.y)];
    const pageDay = headDay ? dayKey(headDay) : undefined;

    const bench = label
      ? [label.replace(' - ', ' ').replace(/^SPECIAL BENCH/, 'Special Bench').replace(/^BENCH/, 'Bench'), (judges.get(label) ?? []).join(', ')].filter(Boolean).join(': ')
      : undefined;
    // The app files this court under Islamabad, so a list heard at another station must always say where.
    const benchName = station !== 'Islamabad' ? [`${station} Registry`, bench].filter(Boolean).join(' — ') : bench;

    for (const a of anchors) {
      if (SERIAL.test(txt(a))) srNo = Number(txt(a));
      const bottom = Math.max(-1, ...bounds.filter((y) => y < a.y - 1)) + 3;
      const span = items.filter((i) => i.y <= a.y + 3 && i.y > bottom && i.y < HEADER_Y && !(i.x < 100 && DAY.test(txt(i))));
      const byRow = (p, q) => q.y - p.y || p.x - q.x;
      const caseNos = span
        .filter((i) => i.x >= SERIAL_COL_MAX && i.x < CASE_COL_MAX)
        .sort(byRow)
        .map((i) => fccCaseNo(i.s))
        .filter(Boolean);
      if (!caseNos.length || srNo === undefined) continue;
      const title = cleanParties(span.filter((i) => i.x >= CASE_COL_MAX && i.x < PARTY_COL_MAX).sort(byRow).map((i) => i.s));
      const above = dayHeads.filter((d) => d.y > a.y).at(-1);
      const entryDay = above?.day ?? pageDay ?? day;
      for (const caseNo of [...new Set(caseNos)]) {
        entries.push({
          ...(benchName ? { bench: benchName } : {}),
          srNo,
          caseNo,
          ...(title ? { title } : {}),
          ...(entryDay ? { day: entryDay } : {}),
        });
      }
    }
    if (dayHeads.length) day = dayHeads.at(-1).day;
    else if (pageDay) day = pageDay;
  }
  return entries;
}

/** Parsed lists, per PDF, for this run (a weekly list serves every day of its week). */
const parsedCache = new Map();

export async function fetchFcc(date) {
  const res = await politeFetch(LIST_API, { headers: { Accept: 'application/json' }, timeoutMs: 45_000 });
  const pdfs = fccPdfsFor(await res.text(), date);
  if (!pdfs.length) {
    log('fcc', `no list published for ${date} yet`);
    return null;
  }
  const entries = [];
  const seen = new Set();
  for (const pdf of pdfs) {
    let parsed = parsedCache.get(pdf.url);
    if (!parsed) {
      const file = await politeFetch(pdf.url, { timeoutMs: 120_000 });
      const pages = await pdfItems(new Uint8Array(await file.arrayBuffer()));
      parsed = parseFccPages(pages, { station: pdf.station });
      parsedCache.set(pdf.url, parsed);
      log('fcc', `${pdf.title}: ${pages.length} pages, ${parsed.length} entries`);
    }
    for (const { day, ...e } of parsed) {
      if (day !== date) continue;
      const key = `${e.bench ?? ''}|${e.srNo}|${e.caseNo}`;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push(e);
    }
  }
  if (!entries.length) {
    if (!pdfs.some((p) => parsedCache.get(p.url).length)) throw new Error('a list is published, but no case in it could be read');
    log('fcc', `nothing listed for ${date}`);
    return null;
  }
  return { source: PAGE_URL, entries };
}
