/**
 * Official Lahore High Court cause lists use three public HTML forms. The data host returns
 * HTTP 403 for /robots.txt and serves the forms and their public results from Pakistan.
 */
import { log, looksLikeChallenge, politeFetch, sleep, squashSpaces } from '../lib/common.mjs';

const base = 'https://data.lhc.gov.pk';
const seats = {
  ucrijaz: 'Lahore',
  bwpsaeed: 'Bahawalpur',
  Mulriaz: 'Multan',
  RWPAbid: 'Rawalpindi',
};
/**
 * Only the regular list is for the one day asked (`dated`). The supplementary page shows about two weeks, and the urgent
 * page has no date field: it shows the coming court day as soon as that list is out. parseLhc keeps the day wanted.
 */
const feeds = [
  { result: 'cause_list_regular_result.php', dated: true, params: (date) => ({ weekDay: date, color: 'All' }) },
  { result: 'cause_list_supply_result.php', dated: false, params: (date) => ({ format1: '', issueDate: '', hearingDate: date, color: 'All' }) },
  { result: 'cause_list_urgent2_result.php', dated: false, params: () => ({}) },
];

const fullYear = (year) => (year.length === 2 ? (Number(year) >= 47 ? '19' : '20') + year : year);

/**
 * The case type in the court's category column. Lahore writes "Writ - Family - Maintenance"; the benches at Multan,
 * Bahawalpur and Rawalpindi write "Crl. Misc.-Post-arrest Bail", with the type before the first hyphen.
 */
function caseType(category, atBench) {
  const [group, subtype] = atBench ? [category.split('-')[0].trim()] : category.split(' - ');
  let type = subtype ?? group;
  if (group === 'Writ' && !/criminal original/i.test(type)) type = 'Writ Petition';
  if (group === 'ICA') type = 'I.C.A.';
  if (/^First Appeal (?:Against|From) Order/i.test(type)) type = 'F.A.O.';
  if (/^Regular First Appeal/i.test(type)) type = 'Regular First Appeal';
  if (/^C\.M\./i.test(type)) type = 'C.M.';
  return type;
}

/** "69725/26", "2496725.4849-16" or a bench's "[4956-B-26]" and "[1-26] in [647-26]" (application 1 in case 647 of 2026). */
function caseNumber(category, raw) {
  const [, first, second] = raw.match(/^\[([^\]]+)\](?:\s*in\s*\[([^\]]+)\])?$/i) ?? [];
  const simple = (second ?? first ?? raw).match(/^(?:\d+\.)?(\d{1,6}(?:-[A-Z]{1,3})?)\s*[/-]\s*(\d{2}|\d{4})$/i);
  if (!simple) return raw;
  const caseNo = `${caseType(category, first !== undefined)} ${simple[1]}/${fullYear(simple[2])}`.trim();
  return second ? `C.M. ${first.replace(/^0+(?=\d)/, '').replace(/\s*-\s*\d+$/, '')} in ${caseNo}` : caseNo;
}

/**
 * An application in a case at Lahore: "CM/2/2427379.22036-16/17" is C.M. 2, filed in 2017, in case 22036 of 2016. Most
 * rows leave out the year of the case: "CM/1/51523/26" is C.M. 1, filed in 2026, in a case 51523 that may be older.
 */
const CM_ROW = /^CM\/(\d{1,6}(?:-[A-Z]{1,3})?)\/(?:\d+\.)?(\d{1,6}(?:-[A-Z]{1,3})?)(?:-(\d{2}))?\.?(?:\/(\d{2,4})?)?$/i;

/**
 * Keep only rows under a bench heading with the requested hearing date.
 * @returns {import('../lib/common.mjs').Entry[]}
 */
export function parseLhc(html, date, seat = 'Lahore') {
  const [year, month, day] = date.split('-');
  const dateLabel = `${day}-${month}-${year}`;
  let active = false;
  let bench;
  let courtRoom;
  let srNo;
  let section;
  let group = 0; // rows heard together, under one serial number
  const rows = [];
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const heading = row.match(/<th\b[^>]*>([\s\S]*?)<\/th>/i)?.[1];
    if (heading && /^\d{2}-\d{2}-\d{4}\b/.test(squashSpaces(heading))) {
      const [dateCell, benchType, ...headingLines] = heading.split(/<br\s*\/?>/i).map(squashSpaces).filter(Boolean);
      active = dateCell === dateLabel;
      const room = headingLines.find((line) => /(?:\bBlock\b|\bCourt(?:\s+Room)?\s+(?:No\.|\d))/i.test(line));
      courtRoom = room?.match(/\bCourt(?:\s+Room)?\s*(?:No\.?\s*)?[([]?\s*([A-Z]*\.?\d+[A-Z]?)\b/i)?.[1];
      bench = headingLines.filter((line) => line !== room).join(', ') || benchType;
      if (bench && seat !== 'Lahore') bench += ` (${seat})`;
      section = srNo = undefined;
      group++;
      continue;
    }
    if (!active) continue;
    const label = row.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1];
    if (label) {
      section = squashSpaces(label);
      srNo = undefined;
      group++;
      continue;
    }
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => squashSpaces(cell[1]));
    const [serial, category, raw, title] = cells;
    if (cells.length < 6 || !raw || !/\d/.test(raw) || !/^(\d+|and)$/i.test(serial)) continue;
    if (/^\d+$/.test(serial)) {
      srNo = Number(serial);
      group++;
    }
    const [, application, number, caseYear, filed] = raw.match(CM_ROW) ?? [];
    const type = caseType(category, false);
    const mainType = type === 'C.M.' ? 'case' : type; // "C.M. (Writ)" does not say what kind of case the application is in
    const entry = {
      bench, courtRoom, srNo,
      caseNo: caseYear ? `C.M. ${application} in ${mainType} ${number}/${fullYear(caseYear)}` : caseNumber(category, raw),
      title: title?.replace(/\s+(?:v\/?s\.?|versus)\s+/i, ' v. '),
      stage: cells.at(-1) || (section && /^supplementary|^urgent/i.test(section) ? section : undefined),
    };
    rows.push({ entry, group, cm: application && !caseYear && filed ? { application, mainType, number, filed: fullYear(filed) } : undefined });
  }
  // The case itself is usually listed under the same serial number: its own row has the year. Otherwise the year stays
  // unknown and is said to be: a guess could point at another lawyer's case, as numbers start again every year.
  for (const { entry, group: own, cm } of rows) {
    if (!cm) continue;
    const main = rows.find((r) => !r.cm && r.group === own && r.entry.caseNo.includes(` ${cm.number}/`))?.entry.caseNo.replace(/^C\.M\. \S+ in /, '');
    entry.caseNo = `C.M. ${cm.application} in ${main ?? `${cm.mainType} ${cm.number} (C.M. filed ${cm.filed})`}`;
  }
  return rows.map((r) => r.entry);
}

/** One seat's page of one list. Throws when the court could not be asked, or its page lists cases we cannot read. */
async function readPage(feed, location, seat, date) {
  const query = new URLSearchParams({
    ...feed.params(date), location, courtName: 'All Courts', bench: '', caseNumber: '',
    partyName: '', lawyerCode: '', lawyerName: '', lawyer_cnic: '', lawyer_mobile: '',
  });
  const url = `${base}/dynamic/${feed.result}?${query.toString().replaceAll('+', '%20')}`;
  const response = await politeFetch(url, { timeoutMs: 40_000 });
  const html = await response.text();
  if (looksLikeChallenge(response, html)) throw new Error('court returned a challenge');
  const found = parseLhc(html, date, seat);
  // The regular list prints its own count: "Total Cases (0)" when nothing is listed for the day.
  if (feed.dated && !found.length && !/Total Cases\s*(?:<[^>]+>\s*)?\(0\)/i.test(html)) throw new Error('the page could not be read (has its layout changed?)');
  return found;
}

/**
 * Every seat's lists for one day. A page that fails is asked for once more at the end. Seats that still could not be read
 * are named in `missing`; when nothing at all was read because of them, it throws.
 */
export async function fetchLhc(date) {
  const entries = [];
  const known = new Set();
  const missing = new Set();
  const pages = feeds.flatMap((feed) => Object.entries(seats).map(([location, seat]) => ({ feed, location, seat })));
  let problem;
  for (let todo = pages, tries = 1; todo.length; tries++) {
    const again = [];
    for (const page of todo) {
      try {
        for (const entry of await readPage(page.feed, page.location, page.seat, date)) {
          const key = JSON.stringify([entry.bench, entry.courtRoom, entry.srNo, entry.caseNo]);
          if (known.has(key)) continue;
          known.add(key);
          entries.push(entry);
        }
      } catch (error) {
        problem = error.message;
        log('lhc', `${page.seat} ${page.feed.result}: ${problem}`);
        // never retry past bot protection, nor a page that will read the same again
        if (tries > 1 || /challenge|could not be read/.test(problem)) missing.add(page.seat);
        else again.push(page);
      }
      await sleep(750);
    }
    // Nothing answered at all: the site is down, so do not ask it everything twice.
    if (again.length === pages.length) {
      for (const page of again) missing.add(page.seat);
      break;
    }
    todo = again;
    if (todo.length) await sleep(10_000);
  }
  if (!entries.length) {
    if (missing.size) throw new Error(`${[...missing].join(', ')}: ${problem}`);
    log('lhc', `no entries found for ${date}`);
    return null;
  }
  return { source: `${base}/case_management/regular_cause_list`, entries, missing: [...missing] };
}

/** The Punjab district CMS requires a CAPTCHA for each cause-list lookup. */
export async function fetchPunjab(date) {
  log('punjab-district', `manual lookup required for ${date}: the public form asks for a CAPTCHA`);
  return undefined; // not asked, which is not the same as "no list"
}
