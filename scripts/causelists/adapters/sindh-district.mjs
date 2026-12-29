/**
 * Sindh district courts (Karachi South, West, East, Central and Malir) — the official case-flow site
 *   https://cases.districtcourtssindh.gos.pk/causelist
 * is a Laravel form: GET the page for a session cookie and CSRF token, GET /loadCourts/<district> for the
 * district's courtrooms ([{ courtcode, court_name }]), then POST { _token, district, court, cdate: dd-Mon-yyyy }
 * once per courtroom. The answer is HTML: a "DAILY LIST (30-Nov-2026)" heading, then one table per jurisdiction
 * (criminal / civil / family) with #, "Case No" (type, number/year, parties and a status line), sections,
 * two advocate columns and, for criminal cases, the FIR.
 *
 * Karachi alone has ~240 courtrooms and each answer takes 3–8 s, so these lists are fetched by their own
 * scheduled workflow (.github/workflows/causelists-sindh-district.yml), one request at a time with a pause
 * in between, never by the deploy job.
 *
 * Privacy: the advocate columns are dropped; only the court, serial, case number, parties and status are kept.
 * robots.txt: checked 2026-11-29 — "User-agent: * / Disallow:" (no rules); politeFetch() re-checks on every run.
 * District courts sit Monday to Saturday (the court form only disables Sundays; Saturday lists are published).
 */
import { addDays, log, looksLikeChallenge, pktToday, politeFetch, USER_AGENT, sleep, squashSpaces, weekdayOf } from '../lib/common.mjs';

export const ORIGIN = 'https://cases.districtcourtssindh.gos.pk';
/** A plain, generic User-Agent for this site (no bot or product name). */
const UA = USER_AGENT;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** App court id → the district number on the court form. */
export const SINDH_DISTRICTS = [
  { id: 'karachi-south-district', district: '2', name: 'Karachi South' },
  { id: 'karachi-west-district', district: '3', name: 'Karachi West' },
  { id: 'karachi-east-district', district: '4', name: 'Karachi East' },
  { id: 'karachi-central-district', district: '5', name: 'Karachi Central' },
  { id: 'karachi-malir-district', district: '6', name: 'Karachi Malir' },
];

/** 2026-11-30 → 30-Nov-2026 */
export function sindhDate(key) {
  const [y, m, d] = key.split('-');
  return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
}

/** District courts sit Monday to Saturday. */
export function isDistrictCourtDay(key) {
  return weekdayOf(key) !== 0;
}

/**
 * The one day a run fetches: 'today' (if the courts sit today, else the next court day) or 'next'.
 * GitHub starts the evening run up to six hours late, after midnight in Pakistan. 'next' means the coming morning all
 * the same, so until 08:00 PKT it is still counted from the day before.
 */
export function districtDay(which = 'next', now = new Date()) {
  const t = pktToday(which === 'next' ? new Date(now.getTime() - 8 * 3_600_000) : now);
  let k = which === 'today' ? t : addDays(t, 1);
  while (!isDistrictCourtDay(k)) k = addDays(k, 1);
  return k;
}

/** "Criminal Appeals" → "Criminal Appeal", so the matcher recognises the type ("Crl.A." etc.). */
function singularType(type) {
  return type
    .replace(/\b(Appeal|Application|Suit|Revision|Case|Petition|Complaint|Reference|Execution)s\b/gi, '$1')
    .replace(/[\s.,;:-]+$/, '')
    .trim();
}

const CASE_CELL = /^(.*?)\s*(\d{1,6})([A-Za-z]{1,2})?\s*\/\s*((?:19|20)\d{2})\s*,\s*([\s\S]*)$/;

/**
 * "Criminal Appeals 38/2026, A son of B V/S The State" → { caseNo: 'Criminal Appeal 38/2026', title: 'A son of B v. The State' }.
 * A letter right after the number ("1751A/2024") is written as a suffix ("1751-A/2024").
 */
export function sindhCase(text) {
  const t = squashSpaces(text);
  const m = CASE_CELL.exec(t);
  if (!m) return null;
  const [, type, number, suffix, year, parties] = m;
  const caseNo = `${singularType(type)} ${number}${suffix ? `-${suffix.toUpperCase()}` : ''}/${year}`.trim();
  const title = parties.replace(/\s+(?:v\/s\.?|vs\.?|versus)\s+/gi, ' v. ').trim();
  return { caseNo, title: title || undefined };
}

/** The courtrooms of a district from /loadCourts/<district>. */
export function parseCourtOptions(json) {
  const list = typeof json === 'string' ? JSON.parse(json) : json;
  if (!Array.isArray(list)) return [];
  return list
    .map((c) => ({ code: String(c?.courtcode ?? '').trim(), name: squashSpaces(c?.court_name) }))
    .filter((c) => /^\d+$/.test(c.code) && c.name);
}

/**
 * One courtroom's daily list. Returns { court, date, entries } where `date` is the list's own date (dd-Mon-yyyy)
 * and every entry carries the courtroom's name as its bench; advocate columns are never read.
 * @returns {{ court?: string, date?: string, entries: import('../lib/common.mjs').Entry[] }}
 */
export function parseSindhList(html) {
  const head = /DAILY\s+LIST\s*\(\s*(?:<b>)?\s*(\d{2}-[A-Za-z]{3}-\d{4})/i.exec(html);
  const courtName = squashSpaces(/IN THE COURT OF\s*([\s\S]*?)<br/i.exec(html)?.[1] ?? '') || undefined;
  const entries = [];
  const tables = html.match(/<table\b[\s\S]*?<\/table>/gi) ?? [];
  for (const table of tables) {
    const header = [...(/<thead\b[\s\S]*?<\/thead>/i.exec(table)?.[0] ?? '').matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map((m) => squashSpaces(m[1]).toLowerCase());
    const caseCol = header.findIndex((h) => /^case\s*no/.test(h));
    if (caseCol < 0) continue;
    const body = /<tbody\b[\s\S]*?<\/tbody>/i.exec(table)?.[0] ?? table;
    for (const [, row] of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
      const cell = cells[caseCol];
      if (!cell) continue;
      const main = /<div\b[^>]*>([\s\S]*?)<\/div>/i.exec(cell)?.[1] ?? cell.replace(/<small\b[\s\S]*?<\/small>/gi, '');
      const parsed = sindhCase(main);
      if (!parsed) continue;
      const sr = squashSpaces(cells[0] ?? '');
      const status = squashSpaces(/<small\b[^>]*>([\s\S]*?)<\/small>/i.exec(cell)?.[1] ?? '').replace(/^status\s*:\s*/i, '');
      entries.push(
        Object.fromEntries(
          Object.entries({
            bench: courtName,
            srNo: /^\d+$/.test(sr) ? Number(sr) : undefined,
            caseNo: parsed.caseNo,
            title: parsed.title,
            stage: status || undefined,
          }).filter(([, v]) => v !== undefined && v !== ''),
        ),
      );
    }
  }
  return { court: courtName, date: head?.[1], entries };
}

/* ------------------------------ fetching ------------------------------ */

const GAP_MS = 1500;
/** Stop starting new requests after this long, so the workflow (60 min) always has time to upload. */
const MAX_MS = (Number(process.env.SINDH_DISTRICT_MAX_MINUTES) || 50) * 60_000;
let startedAt = 0;

async function withRetry(what, fn, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn(i);
    } catch (e) {
      last = e;
      if (/challenge/.test(e?.message ?? '')) throw e; // never retry past bot protection
      if (i < tries - 1) await sleep(5_000 * 2 ** i); // 5 s, 10 s
    }
  }
  throw new Error(`${what}: ${last?.message ?? last}`);
}

async function get(url, headers = {}) {
  const res = await politeFetch(url, { headers: { 'User-Agent': UA, ...headers }, timeoutMs: 45_000 });
  const text = await res.text();
  if (looksLikeChallenge(res, text)) throw new Error('court returned a challenge');
  return { res, text };
}

/** A fresh session: cookies + the form's CSRF token. */
async function openSession() {
  const { res, text } = await get(`${ORIGIN}/causelist`);
  const token = /name="_token"\s+value="([^"]+)"/.exec(text)?.[1];
  if (!token) throw new Error('no form token on the cause-list page');
  const cookie = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  return { token, cookie };
}

/**
 * Every courtroom of one Karachi district for one day, one request at a time.
 * Returns { source, entries, missing: names of the courtrooms that could not be read }, or null when nothing is listed.
 * Throws when the site could not be reached, or answered for no courtroom with a list while others failed.
 */
export async function fetchSindhDistrict(date, courtId) {
  const d = SINDH_DISTRICTS.find((x) => x.id === courtId);
  if (!d) return null;
  if (!isDistrictCourtDay(date)) return undefined;
  if (!startedAt) startedAt = Date.now();
  const tag = courtId;
  let session = await withRetry('session', openSession);
  await sleep(GAP_MS);
  const { text: options } = await withRetry('courtrooms', () => get(`${ORIGIN}/loadCourts/${d.district}`, { Accept: 'application/json', Cookie: session.cookie }));
  let rooms = parseCourtOptions(options);
  if (!rooms.length) throw new Error('the court form lists no courtrooms (has it changed?)');
  // For a quick manual check: SINDH_DISTRICT_LIMIT=3 fetches only the first three courtrooms of each district.
  const limit = Number(process.env.SINDH_DISTRICT_LIMIT);
  if (limit > 0) rooms = rooms.slice(0, limit);
  const cdate = sindhDate(date);
  const entries = [];
  const failed = [];
  let listed = 0;
  let done = 0;
  for (const room of rooms) {
    if (Date.now() - startedAt > MAX_MS) {
      log(tag, `${date}: time limit reached after ${done} of ${rooms.length} courtrooms — publishing what was fetched`);
      break;
    }
    await sleep(GAP_MS);
    try {
      const html = await withRetry(room.code, async (attempt) => {
        // A 419 (expired form token) or other failure: start a new session before trying again.
        if (attempt > 0) session = await openSession();
        const res = await politeFetch(`${ORIGIN}/causelist`, {
          method: 'POST',
          headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded', Cookie: session.cookie, Referer: `${ORIGIN}/causelist` },
          body: new URLSearchParams({ _token: session.token, district: d.district, court: room.code, cdate }).toString(),
          timeoutMs: 60_000,
        });
        const text = await res.text();
        if (looksLikeChallenge(res, text)) throw new Error('court returned a challenge');
        return text;
      });
      const list = parseSindhList(html);
      if (list.date && list.date.toLowerCase() !== cdate.toLowerCase()) {
        log(tag, `${date}: courtroom ${room.code} answered for ${list.date} — skipped`);
      } else if (list.entries.length) {
        listed++;
        for (const e of list.entries) entries.push(e.bench ? e : { bench: room.name, ...e });
      } else if (!list.date || /<td\b/i.test(html)) {
        // A courtroom with nothing listed prints the "DAILY LIST (28-Dec-2026)" heading and no table.
        throw new Error('the page could not be read (has its layout changed?)');
      }
    } catch (e) {
      failed.push(room.name);
      log(tag, `${date}: courtroom ${room.code} failed — ${e.message}`);
      if (/challenge/.test(e.message)) break;
    }
    done++;
  }
  log(tag, `${date}: ${entries.length} cases from ${listed} of ${rooms.length} courtrooms${failed.length ? `, ${failed.length} failed` : ''}`);
  const missing = [...new Set([...failed, ...rooms.slice(done).map((r) => r.name)])];
  if (!entries.length) {
    if (missing.length) throw new Error(`${missing.length} of ${rooms.length} courtrooms could not be read`);
    return null;
  }
  return { source: `${ORIGIN}/causelist`, entries, missing };
}
