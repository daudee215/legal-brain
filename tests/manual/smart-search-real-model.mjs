// Manual check of Smart search with the REAL model in Chromium (not run by CI): first-load time, per-query timings
// and top results, and that nothing is requested from another website. Build first (npm run build), serve out/
// (npx serve out -l 4192), then: node tests/manual/smart-search-real-model.mjs http://localhost:4192
import { readdirSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { withEnglishHint } from '../../src/lib/urduGlossary.ts';

const base = process.argv[2];
const browser = await chromium.launch();
const page = await browser.newPage();
const outside = [];
page.on('request', (r) => {
  const u = new URL(r.url());
  if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) outside.push(r.url());
});
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') console.log('[console]', m.type(), m.text().slice(0, 200)); });

await page.goto(`${base}/app/case-law/`);
await page.getByLabel('Search judgments').fill('bail');
const t0 = Date.now();
await page.getByRole('button', { name: 'Smart search' }).click();
await page.getByRole('status').filter({ hasText: /Results are ranked by meaning|couldn’t be loaded|can’t run/ }).waitFor({ timeout: 600_000 });
console.log('status:', await page.getByRole('status').filter({ hasText: /smart search|ranked/i }).first().textContent());
console.log('requests to other websites by the app during the real model load:', outside.length ? [...outside] : 'none');
console.log(`first load (download + init, cold cache): ${((Date.now() - t0) / 1000).toFixed(1)} s`);

// the worker's hashed chunk in the build output (the one that loads the Smart search manifest)
const chunkDir = 'out/_next/static/chunks';
const chunk = readdirSync(chunkDir).find((f) => f.endsWith('.js') && readFileSync(`${chunkDir}/${f}`, 'utf8').includes('/search/model/manifest.json'));
const workerUrl = `${base}/_next/static/chunks/${chunk}`;
console.log('worker chunk:', workerUrl);

const queries = [
  ['caselaw', 'bail in a murder case where the accused is a woman'],
  ['caselaw', 'قتل کے مقدمے میں عورت ملزمہ کی ضمانت'],
  ['caselaw', 'مالک مکان کرایہ دار کو گھر سے نکالنا چاہتا ہے'],
  ['caselaw', 'custody of minor child with mother after divorce'],
  ['caselaw', 'بچے کی حوالگی ماں کو'],
  ['caselaw', 'dishonoured cheque criminal liability'],
  ['statutes', 'law about renting houses and tenants'],
  ['statutes', 'کرایہ داری کا قانون'],
  ['statutes', 'protection of women against harassment at workplace'],
  ['sections', 'police refuses to register FIR'],
];

const results = await page.evaluate(async ({ workerUrl, queries, hinted }) => {
  const w = new Worker(workerUrl, { type: 'module' });
  const t = performance.now();
  await new Promise((ok, bad) => {
    w.onmessage = (e) => (e.data.type === 'ready' ? ok() : e.data.type === 'error' ? bad(new Error(e.data.message)) : null);
    w.postMessage({ type: 'load' });
  });
  const warm = performance.now() - t;
  const out = [];
  let id = 1;
  for (const [set, text] of queries) {
    const t1 = performance.now();
    const r = await new Promise((ok) => {
      w.onmessage = (e) => e.data.type === 'result' && ok(e.data);
      w.postMessage({ type: 'search', reqId: id++, set, text: hinted[text], k: 3 });
    });
    out.push({ set, text, total: Math.round(performance.now() - t1), embedMs: r.embedMs, rankMs: r.rankMs, hits: r.hits });
  }
  return { warm: Math.round(warm), out };
}, { workerUrl, queries, hinted: Object.fromEntries(queries.map(([, t]) => [t, withEnglishHint(t)])) });

console.log(`second worker start (model from browser cache): ${results.warm} ms`);
const titles = {};
for (const court of ['sc', 'shc', 'lhc', 'ihc', 'phc', 'gbsac', 'pakistancaselaw']) {
  for (const j of await (await page.request.get(`${base}/caselaw/${court}/index.json`)).json()) titles[j.id] = j.title;
}
const meta = await (await page.request.get(`${base}/statutes/meta.json`)).json();
for (const s of meta.sources) {
  if (!s.count) continue;
  for (const l of await (await page.request.get(`${base}/statutes/${s.id}.json`)).json()) titles[l.id] = `${l.title} [${s.province}]`;
}
for (const r of results.out) {
  console.log(`\n[${r.set}] "${r.text}" — ${r.total} ms (embed ${r.embedMs} ms, rank ${r.rankMs} ms)`);
  for (const h of r.hits) console.log(`   ${h.score.toFixed(3)}  ${h.id}  ${titles[h.id] ?? ''}`);
}
console.log('\nrequests to other websites:', outside.length ? outside : 'none');
await browser.close();
