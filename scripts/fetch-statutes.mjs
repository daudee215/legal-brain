/**
 * Build the index of statutes from the OFFICIAL government code websites only.
 *
 *   npm run statutes                                   refresh every source
 *   npm run statutes -- --only=sindh,kp                refresh some sources, keep the rest as committed
 *   npm run statutes -- --pdfs=federal,kp,balochistan  also open each law's page once to record its official PDF link
 *   npm run statutes -- --pdfs=kp --max-details=50     …at most 50 law pages this run (the rest next time)
 *
 * Sources: Pakistan Code (pakistancode.gov.pk), Punjab Code (punjabcode.punjab.gov.pk), Sindh Code
 * (sindhlaws.gov.pk), KP Code (kpcode.kp.gov.pk) and Balochistan Code (balochistancode.gob.pk).
 *
 * Only metadata and links are stored (title, year, number, promulgation date, department, official page, official
 * PDF): every site serves the text itself as PDF, which stays on the official site.
 *
 * Output (committed, served as static files):
 *   public/statutes/<source>.json  — that source's laws, sorted by title
 *   public/statutes/meta.json      — per source: status of the last attempt, count, when it last succeeded
 *
 * Polite: one request at a time with a pause, robots.txt honoured, a generic User-Agent. A site that cannot be
 * reached (some Pakistani government sites refuse foreign IPs) is recorded as "unreachable" and its previously
 * committed list is kept unchanged.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { robotsAllows, sleep } from './causelists/lib/common.mjs';
import {
  BALOCHISTAN_BASE,
  KP_BASE,
  PAKISTAN_CODE_BASE,
  PUNJAB_BASE,
  SINDH_BASE,
  balochistanPdf,
  finalise,
  kpPdf,
  pakistanCodePdf,
  parseArtList,
  parseBalochistan,
  parsePakistanCode,
  parseSindhYear,
  parseSindhYears,
} from './statutes/parse.mjs';

const OUT = path.join(process.cwd(), 'public', 'statutes');
const CACHE = path.join(process.cwd(), '.cache', 'statutes');
const AGENT = 'WakeelProStatuteIndex';
const USER_AGENT = `${AGENT}/1.0 (+https://wakeelpropk.com)`;
const PAUSE_MS = 1_000;
const MAX_BYTES = 3 * 1024 * 1024;

/* ------------------------------------------------ polite HTTP ------------------------------------------------ */

class Unreachable extends Error {}

const robots = new Map();
let lastRequest = 0;

async function robotsFor(origin) {
  if (robots.has(origin)) return robots.get(origin);
  let txt = null;
  try {
    const res = await fetch(`${origin}/robots.txt`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
    const body = res.ok ? await res.text() : '';
    if (res.ok && !/^\s*</.test(body) && /user-agent/i.test(body)) txt = body;
  } catch (error) {
    if (isNetworkError(error)) throw new Unreachable(`${origin} did not answer (${reason(error)})`);
  }
  robots.set(origin, txt);
  return txt;
}

const reason = (error) => error.cause?.code ?? error.cause?.message ?? error.name ?? error.message;
const isNetworkError = (error) => error.name === 'TimeoutError' || error.name === 'AbortError' || /fetch failed/i.test(error.message);

/** GET with our User-Agent, robots.txt, a pause between requests and two retries on network errors. */
async function get(url, { timeoutMs = 90_000 } = {}) {
  const u = new URL(url);
  if (!robotsAllows(await robotsFor(u.origin), u.pathname + u.search, AGENT)) throw new Error(`robots.txt disallows ${u.pathname}`);
  for (let attempt = 1; ; attempt++) {
    const wait = lastRequest + PAUSE_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequest = Date.now();
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*' }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
      if (res.status === 429 || res.status >= 500) throw Object.assign(new Error(`HTTP ${res.status} for ${u.pathname}`), { retry: true });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${u.pathname}`);
      return await res.text();
    } catch (error) {
      const network = isNetworkError(error);
      if (attempt >= 3 || !(network || error.retry)) throw network ? new Unreachable(`${u.origin} did not answer (${reason(error)})`) : error;
      await sleep(attempt * 5_000);
    }
  }
}

/* -------------------------------------------------- sources -------------------------------------------------- */

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** Page through an artlist listing (`…/<offset>`) until a page adds nothing new. */
async function pageThrough(urlFor, base, perPage, maxPages = 200) {
  const rows = [];
  const seen = new Set();
  for (let page = 0; page < maxPages; page++) {
    const found = parseArtList(await get(urlFor(page * perPage)), base);
    const fresh = found.filter((r) => !seen.has(r.url));
    for (const r of fresh) seen.add(r.url);
    rows.push(...fresh);
    if (fresh.length === 0 || found.length < perPage) break;
  }
  return rows;
}

export const SOURCES = [
  {
    id: 'federal',
    province: 'Federal',
    name: 'Pakistan Code',
    site: 'https://pakistancode.gov.pk/english/',
    async list() {
      const rows = [];
      for (const letter of LETTERS) rows.push(...parsePakistanCode(await get(`${PAKISTAN_CODE_BASE}LGu0xAD?alp=${letter}&page=1&action=inactive`)));
      return rows;
    },
    pdfFrom: pakistanCodePdf,
  },
  {
    id: 'punjab',
    province: 'Punjab',
    name: 'Punjab Code',
    site: 'https://punjabcode.punjab.gov.pk/',
    // same listing software as the KP Code; layout checked on an archived copy only (the site is not reachable from here)
    list: () => pageThrough((offset) => `${PUNJAB_BASE}en/alphabetical/all/50/${offset}`, PUNJAB_BASE, 50),
  },
  {
    id: 'sindh',
    province: 'Sindh',
    name: 'Sindh Code',
    site: 'https://sindhlaws.gov.pk/',
    async list() {
      const rows = [];
      for (const kind of ['ACT', 'ORDINANCE']) {
        const years = parseSindhYears(await get(`${SINDH_BASE}Chrono.aspx?pg=${kind}`), kind);
        for (const year of years) rows.push(...parseSindhYear(await get(`${SINDH_BASE}SindhGazetteDetail.aspx?X=${kind}&Year=${year}`), kind, year));
      }
      return rows;
    },
  },
  {
    id: 'kp',
    province: 'KP',
    name: 'Khyber Pakhtunkhwa Code',
    site: 'https://kpcode.kp.gov.pk/',
    list: () => pageThrough((offset) => `${KP_BASE}homepage/list_all_law/0/100/${offset}`, KP_BASE, 100),
    pdfFrom: kpPdf,
  },
  {
    id: 'balochistan',
    province: 'Balochistan',
    name: 'Balochistan Code',
    site: 'https://balochistancode.gob.pk/',
    list: async () => parseBalochistan(await get(`${BALOCHISTAN_BASE}laws_rules.aspx?wise=alphabetical&opento=1`, { timeoutMs: 180_000 })),
    pdfFrom: balochistanPdf,
  },
];

/* ---------------------------------------------------- run ---------------------------------------------------- */

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function atomicWrite(file, content) {
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temporary, content);
  await fs.rename(temporary, file);
}

const optionList = (argv, name) =>
  argv
    .find((a) => a.startsWith(`--${name}=`))
    ?.slice(name.length + 3)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

async function main(argv = process.argv.slice(2)) {
  const only = optionList(argv, 'only');
  const pdfs = new Set(optionList(argv, 'pdfs') ?? []);
  const maxDetails = Number(optionList(argv, 'max-details')?.[0] ?? Infinity);
  const unknown = [...(only ?? []), ...pdfs].filter((id) => !SOURCES.some((s) => s.id === id));
  if (unknown.length) throw new Error(`Unknown source(s): ${unknown.join(', ')} (use ${SOURCES.map((s) => s.id).join(', ')})`);

  await fs.mkdir(OUT, { recursive: true });
  await fs.mkdir(CACHE, { recursive: true });
  const metaFile = path.join(OUT, 'meta.json');
  const oldMeta = await readJson(metaFile, { sources: [] });
  const pdfCacheFile = path.join(CACHE, 'pdf-links.json');
  const pdfCache = await readJson(pdfCacheFile, {});
  const now = new Date().toISOString();
  const meta = { generatedAt: now, sources: [] };
  let detailsLeft = maxDetails;

  for (const source of SOURCES) {
    const file = path.join(OUT, `${source.id}.json`);
    const previous = await readJson(file, []);
    const before = oldMeta.sources.find((s) => s.id === source.id) ?? {};
    const entry = { id: source.id, province: source.province, name: source.name, site: source.site };
    if (only && !only.includes(source.id)) {
      meta.sources.push({ ...entry, ...before, count: previous.length });
      continue;
    }
    console.log(`[statutes:${source.id}] listing ${source.site}`);
    try {
      const rows = await source.list();
      if (rows.length === 0) throw new Error('the listing parsed to no laws — has the site changed?');
      // keep PDF links found on earlier runs
      const knownPdf = new Map(previous.filter((r) => r.pdf).map((r) => [r.url, r.pdf]));
      for (const r of rows) r.pdf ??= knownPdf.get(r.url) ?? pdfCache[r.url] ?? undefined;
      if (pdfs.has(source.id) && source.pdfFrom) {
        // the same law can be listed twice (e.g. under "T" for "The …"): open each page once
        const missing = [...new Set(rows.filter((r) => !r.pdf && !(r.url in pdfCache)).map((r) => r.url))];
        console.log(`[statutes:${source.id}] ${missing.length} law pages to open for PDF links`);
        for (const url of missing) {
          if (detailsLeft-- <= 0) break;
          try {
            pdfCache[url] = source.pdfFrom(await get(url)) ?? null;
            for (const r of rows) if (r.url === url && pdfCache[url]) r.pdf = pdfCache[url];
          } catch (error) {
            if (error instanceof Unreachable) throw error;
            console.warn(`[statutes:${source.id}] ${url}: ${error.message}`);
          }
          if (Object.keys(pdfCache).length % 25 === 0) await atomicWrite(pdfCacheFile, JSON.stringify(pdfCache));
        }
        await atomicWrite(pdfCacheFile, JSON.stringify(pdfCache));
      }
      const laws = finalise(rows, source.id === 'federal' ? 'pk' : source.id);
      const body = JSON.stringify(laws);
      if (Buffer.byteLength(body) > MAX_BYTES) throw new Error(`${source.id}.json would be ${(Buffer.byteLength(body) / 1e6).toFixed(1)} MB (limit 3 MB)`);
      await atomicWrite(file, body);
      meta.sources.push({ ...entry, status: 'ok', count: laws.length, withPdf: laws.filter((l) => l.pdf).length, checkedAt: now, updatedAt: now });
      console.log(`[statutes:${source.id}] ${laws.length} laws (${laws.filter((l) => l.pdf).length} with a PDF link)`);
    } catch (error) {
      const status = error instanceof Unreachable ? 'unreachable' : 'failed';
      console.warn(`[statutes:${source.id}] ${status}: ${error.message} — keeping the ${previous.length} laws already committed`);
      meta.sources.push({
        ...entry,
        status,
        error: error.message,
        count: previous.length,
        withPdf: previous.filter((l) => l.pdf).length,
        checkedAt: now,
        ...(before.updatedAt ? { updatedAt: before.updatedAt } : {}),
      });
      if (!previous.length) await atomicWrite(file, '[]');
    }
  }
  await atomicWrite(metaFile, `${JSON.stringify(meta, null, 2)}\n`);
  console.log(`[statutes] wrote ${path.relative(process.cwd(), OUT)}: ${meta.sources.map((s) => `${s.id} ${s.count} (${s.status})`).join(', ')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
