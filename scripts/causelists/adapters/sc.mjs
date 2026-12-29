/**
 * Supreme Court of Pakistan — cause lists from scp.gov.pk (the court's new address; the old supremecourt.gov.pk
 * refuses scripts, the new one does not).
 *
 * https://scp.gov.pk/CauseList lists plain PDF files under documents/CauseLists/<isb|lhr>/:
 *   fcl_48_07dec2026_11dec2026_r5.pdf   final cause list for a week (Islamabad; "fcl_33_l_…" = Lahore Branch Registry)
 *   scl_564_11dec2026.pdf               supplementary list for one day (or a range)
 *   pcl_… proposed list, DN_… delisting notice: not hearings, skipped.
 * robots.txt (checked 2026-12-11): "User-agent: * Allow: /", Content-Signal search=yes, ai-train=no. We only index
 * the lists for lawyers to find their own cases; nothing goes into AI training.
 *
 * PDF layout: a page header with the bench ("BENCH - I") and date; at each bench's start the judges' names; day
 * headings ("Monday, 07-Dec-2026"); then rows with a serial number (or "and (2)" for a case heard with the one above)
 * in the left margin, the case number and subject in the next column, the parties, then the advocates (not kept).
 */
import { log, politeFetch, squashSpaces } from '../lib/common.mjs';
import { pdfItems } from '../lib/pdf.mjs';

const ORIGIN = 'https://scp.gov.pk';
const LIST_URL = `${ORIGIN}/CauseList`;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** "07dec2026" → "2026-12-07" */
function isoOf(token) {
  const m = /^(\d{1,2})([a-z]{3})(\d{4})$/i.exec(token);
  if (!m || !MONTHS[m[2].toLowerCase()]) return null;
  return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

/**
 * The hearing lists linked from the cause-list page: final (weekly) and supplementary lists, with the dates each covers.
 * Of several revisions of one list only the latest ("_r5") is kept.
 * @returns {{ url: string, kind: 'final' | 'supplementary', registry: 'isb' | 'lhr', from: string, to: string }[]}
 */
export function parseScListPage(html) {
  const found = new Map();
  const re = /href\s*=\s*["']([^"']*documents\/CauseLists\/(isb|lhr)\/((fcl|scl)_[^"'/]+?)\.pdf)["']/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const name = m[3].toLowerCase();
    const dates = (name.match(/\d{1,2}[a-z]{3}\d{4}/g) ?? []).map(isoOf).filter(Boolean);
    if (!dates.length) continue;
    const rev = Number(/_r(\d+)$/.exec(name)?.[1] ?? 0);
    const key = name.replace(/_r\d+$/, '');
    const prev = found.get(key);
    if (prev && prev.rev >= rev) continue;
    found.set(key, {
      url: new URL(m[1], `${ORIGIN}/`).toString(),
      kind: m[4].toLowerCase() === 'fcl' ? 'final' : 'supplementary',
      registry: m[2].toLowerCase(),
      from: dates[0],
      to: dates.at(-1),
      rev,
    });
  }
  return [...found.values()].map((x) => ({ url: x.url, kind: x.kind, registry: x.registry, from: x.from, to: x.to }));
}

const SERIAL = /^\d{1,4}$/;
const LINKED = /^and\s*\(\d+\)$/i;
const DAY = /^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s*(\d{1,2}-[A-Za-z]{3}-\d{4})$/;
// "BENCH - I" … ; a registry with one bench prints just "BENCH" (or "BENCH -")
const BENCH = /^BENCH(?:\s*-\s*([IVXL]+)|\s*-)?$/i;
const benchOf = (s) => (BENCH.exec(s.trim())[1] ?? '').toUpperCase() || 'ONE';
const LEFT_MAX = 60;
const CASE_COL_MIN = 60;
const PARTY_COL_MIN = 220;
const PARTY_COL_MAX = 395;

/** "07-Dec-2026" → "2026-12-07" */
const dayIso = (s) => isoOf(s.replace(/-/g, '').toLowerCase());

/** "C.P.L.A.226/2026" → "C.P.L.A. 226/2026"; "Crl.A.27-L/2026" → "Crl.A. 27-L/2026". */
export function scCaseNo(text) {
  const t = squashSpaces(text).replace(/(\d)\s*-\s*([A-Za-z]{1,2})\s*\//g, '$1-$2/');
  const m = /^(.*?)\s*(\d{1,6}(?:-[A-Za-z]{1,2})?)\s*\/\s*((?:19|20)\d{2})/.exec(t);
  if (!m) return null;
  const type = m[1].trim();
  if (!type || type.length > 30 || !/[A-Za-z]/.test(type)) return null;
  return `${type} ${m[2].toUpperCase()}/${m[3]}`;
}

function cleanParties(parts) {
  return squashSpaces(parts.join(' ')).replace(/\s+v\.?\s+/gi, ' v. ').slice(0, 160);
}

/**
 * Entries heard on `date` (or on every day when `date` is omitted), from the positioned text of every page.
 * @param {{ x: number, y: number, s: string }[][]} pages
 * @param {{ date?: string, registry?: 'isb' | 'lhr' }} [opts]
 * @returns {(import('../lib/common.mjs').Entry & { date?: string })[]}
 */
export function parseScPages(pages, { date, registry = 'isb' } = {}) {
  const judges = new Map(); // bench number → "JUSTICE A, JUSTICE B"
  const entries = [];
  let day;
  let benchNo;
  let serial; // a linked case ("and (2)") at the top of a page belongs to the serial on the page before
  for (const items of pages) {
    const topY = Math.max(...items.map((i) => i.y));
    const headBench = items.find((i) => i.x > 400 && i.y > topY - 20 && BENCH.test(i.s.trim()));
    if (headBench) benchNo = benchOf(headBench.s);
    // judges named where a bench starts: "BENCH - I" in the margin with JUSTICE … beside it
    for (const b of items.filter((i) => i.x < LEFT_MAX && BENCH.test(i.s.trim()))) {
      const names = items
        .filter((i) => i.x > 150 && Math.abs(i.y - b.y) < 40 && /^JUSTICE\b/i.test(i.s.trim()))
        .sort((p, q) => q.y - p.y)
        .map((i) => squashSpaces(i.s));
      if (names.length) judges.set(benchOf(b.s), names.join(', '));
    }
    const days = items
      .filter((i) => DAY.test(i.s.trim()))
      .map((i) => ({ y: i.y, iso: dayIso(DAY.exec(i.s.trim())[1]) }))
      .sort((p, q) => q.y - p.y);
    const anchors = items.filter((i) => i.x < LEFT_MAX && (SERIAL.test(i.s.trim()) || LINKED.test(i.s.trim()))).sort((p, q) => q.y - p.y);
    const stops = items.filter((i) => (i.x < LEFT_MAX && BENCH.test(i.s.trim())) || DAY.test(i.s.trim())).map((i) => i.y);

    anchors.forEach((a, idx) => {
      const dayHere = days.filter((d) => d.y > a.y).at(-1)?.iso ?? day;
      const top = a.y + 4;
      const bottom = Math.max(anchors[idx + 1]?.y ?? -1, ...stops.filter((y) => y < a.y), -1) + 4;
      const span = items.filter((i) => i.y <= top && i.y > bottom);
      const byRow = (p, q) => q.y - p.y || p.x - q.x;
      const firstCase = span.filter((i) => i.x >= CASE_COL_MIN && i.x < PARTY_COL_MIN && Math.abs(i.y - a.y) < 3).sort(byRow);
      const caseNo = scCaseNo(firstCase.map((i) => i.s).join(' '));
      if (SERIAL.test(a.s.trim())) serial = Number(a.s.trim());
      if (!caseNo || (date && dayHere !== date)) return;
      const parties = span.filter((i) => i.x >= PARTY_COL_MIN && i.x < PARTY_COL_MAX).sort(byRow).map((i) => i.s);
      const where = registry === 'lhr' ? 'Lahore Branch Registry' : '';
      const benchName = benchNo === 'ONE' ? where || 'Bench' : benchNo ? `${where ? `${where}, ` : ''}Bench ${benchNo}` : where || undefined;
      entries.push({
        ...(benchNo && judges.get(benchNo) ? { bench: judges.get(benchNo) } : {}),
        ...(benchName ? { courtRoom: benchName } : {}),
        ...(serial ? { srNo: serial } : {}),
        caseNo,
        title: cleanParties(parties),
        ...(LINKED.test(a.s.trim()) ? { stage: 'Heard with the case above' } : {}),
        ...(date ? {} : { date: dayHere }),
      });
    });
    if (days.length) day = days.at(-1).iso;
  }
  return entries;
}

export async function fetchSc(date) {
  const html = await (await politeFetch(LIST_URL, { timeoutMs: 45_000 })).text();
  const all = parseScListPage(html);
  if (!all.length) throw new Error('no list could be found on the cause-list page');
  const lists = all.filter((l) => l.from <= date && date <= l.to);
  if (!lists.length) {
    log('sc', `no list covering ${date} yet`);
    return null;
  }
  const entries = [];
  let read = 0; // cases on any day: a week's list may well have none on this one
  for (const l of lists) {
    const bytes = new Uint8Array(await (await politeFetch(l.url, { timeoutMs: 180_000 })).arrayBuffer());
    const pages = await pdfItems(bytes);
    const found = parseScPages(pages, { date, registry: l.registry });
    read += found.length || parseScPages(pages, { registry: l.registry }).length;
    log('sc', `${l.url.split('/').pop()}: ${pages.length} pages, ${found.length} entries for ${date}`);
    entries.push(...found);
  }
  if (!read) throw new Error('a list is published, but no case in it could be read');
  return entries.length ? { source: LIST_URL, entries } : null;
}
