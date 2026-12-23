/**
 * Download judgments of the Supreme Appellate Court, Gilgit-Baltistan from the Court's judgments page.
 *
 *   node scripts/fetch-gbsac-judgments.mjs [cache-dir] [--new-only] [--limit=N]
 *
 * Then: node scripts/import-gbsac-judgments.mjs [cache-dir]
 */
import { createHash } from 'node:crypto';
import { fetchJudgments, listingText, textOf } from './high-court-fetch.mjs';

const base = 'https://sacgb.gov.pk';
const listing = base + '/Judgments.html';

export function parseListing(html) {
  const links = html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<a\b[^>]*\bhref\s*=\s*(["'])\s*([^"']*?\.pdf)\s*\1[^>]*>([\s\S]*?)<\/a>/gi);
  const rows = new Map();
  for (const [, , href, inner] of links) {
    const url = new URL(href.replace(/&amp;/g, '&'), listing);
    if (url.origin !== base || !/^\/(?:%20)*Judgments\//i.test(url.pathname)) continue;
    // Newer entries read "Cr.Appeal No.03/2024<br>A Vs B"; older ones are the title alone.
    const parts = inner.split(/<br\s*\/?>/i).map(textOf).filter(Boolean);
    const numbered = parts.length > 1 && /\d/.test(parts[0]);
    const hex = createHash('sha256').update(url.pathname).digest('hex').slice(0, 16);
    const n = BigInt(`0x${hex}`).toString();
    rows.set(n, {
      n,
      pdf: url.href,
      caseNo: numbered ? parts[0] : '',
      title: (numbered ? parts.slice(1) : parts).join(' ').replace(/^\(\d+\)\s*\.?\s*/, ''),
      reported: false,
    });
  }
  return [...rows.values()];
}

if (process.argv[1]?.endsWith('fetch-gbsac-judgments.mjs')) {
  fetchJudgments('gbsac', async () => parseListing(await listingText(listing))).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
