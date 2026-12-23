/**
 * Download the latest Supreme Court judgments (the newest 25 the Court lists; its full search needs a CAPTCHA,
 * which we do not try to pass). Runs from a Pakistani connection.
 *
 *   node scripts/fetch-sc-judgments.mjs [cache-dir] [--new-only] [--limit=N]
 *
 * Then, always with --merge so the judgments already in the library are kept:
 *   node scripts/import-sc-latest-judgments.mjs [cache-dir]
 */
import { fetchJudgments, hrefOf, listingText, rowsOf, textOf } from './high-court-fetch.mjs';

const base = 'https://www.scp.gov.pk';
const listing = base + '/LatestJudgments';

export function parseListing(html) {
  return rowsOf(html).flatMap((row) => {
    // Sr. no, subject, case no, title, author judge, judgment date, upload date, citation, SC citation, download.
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => cell[1]);
    if (cells.length < 10) return [];
    const url = new URL(hrefOf(cells[9]) || '/', listing);
    const name = decodeURIComponent(url.pathname).match(/^\/Judgments\/([^/]+)\.pdf$/i)?.[1];
    if (url.origin !== base || !name) return [];
    return [{
      // The same id the older dataset import gives: c.a._1_2020.pdf → sc-c-a-1-2020.
      n: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      pdf: url.href,
      topic: textOf(cells[1]).split('/')[0].trim(),
      caseNo: textOf(cells[2]),
      title: textOf(cells[3]),
      bench: textOf(cells[4]),
      date: textOf(cells[5]),
      citation: [textOf(cells[7]), textOf(cells[8])].filter(Boolean).join(', '),
      reported: false,
    }];
  });
}

if (process.argv[1]?.endsWith('fetch-sc-judgments.mjs')) {
  fetchJudgments('sc', async () => parseListing(await listingText(listing))).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
