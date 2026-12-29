/* Wakeel Pro offline cache.
 * - /_next/static/ (hashed, immutable): cache-first.
 * - Pages: the newest one when it and its files arrive within a few seconds, else the saved copy of that same page.
 *   A page is saved only once every script and style it lists is saved, so a saved page always works.
 * - The pages a lawyer needs at court (CORE) are saved with their files on install, and again twice a day while the
 *   app is used, so they open offline even if never visited and never run an old release for long. The chamber's data
 *   is already kept on the device.
 * - Judgments that were opened (/caselaw/<court>/<id>.json): newest first, else the saved copy. The pages that show them
 *   (CASE_LAW) are saved with the first one.
 * - Tapped links: Next.js asks for the page's data (…/index.txt). If that does not come, the saved page opens instead.
 * - The big lists asked for by version (?v=…, see next.config.ts), the Urdu font and the logo: cache-first.
 * - Cross-origin requests and non-GET requests are left alone.
 * - /status/ (public client status links): network only, never cached.
 * - The Smart search model's own cache (src/lib/semantic/protocol.ts) survives updates: it is a one-time download.
 */

// The cache names stay the same from one version of this file to the next: a new worker takes over what the old one
// saved, so there is never a moment with nothing saved.
const VERSION = 'lb-v3';
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const JUDGMENTS = 'wakeel-judgments';
const LISTS = 'wakeel-lists';
// Raise the number when a file in public/fonts/ or public/brand/ changes.
const LOOK = 'wakeel-look-1';
const KEEP = ['wakeel-smart-search', JUDGMENTS, LISTS, LOOK];
const CORE = [
  '/app/',
  '/app/today/',
  '/app/cases/',
  '/app/case/',
  '/app/cause-list/',
  '/app/diary/',
  '/app/tasks/',
  '/app/deadlines/', // only sends the visitor on to /app/tasks/; kept for old bookmarks
  '/app/clients/',
  '/app/munshi/',
];
/** Saved too once a judgment was opened: moving inside the app never saves a page, and without these its kept text could not be read. */
const CASE_LAW = ['/app/case-law/read/', '/app/case-law/'];
/** When the CORE pages were last all saved, kept beside them. */
const SAVED_AT = '/sw-saved-at';
const WAIT_MS = 4000;
const DATA_WAIT_MS = 8000;
const HALF_DAY_MS = 12 * 3600 * 1000;
const MONTH_MS = 30 * 24 * 3600 * 1000;
const MAX_JUDGMENTS = 300;
const JUDGMENT = /^\/caselaw\/[^/]+\/(?!index\.json$)[^/]+\.json$/;

/** The /_next/static/ script and style files a page's HTML loads. */
function staticAssetsIn(html) {
  const out = new Set();
  const re = /["'(](\/_next\/static\/[^"'()\s\\]+?\.(?:js|css))["')\\]/g;
  for (let m = re.exec(html); m; m = re.exec(html)) out.add(m[1]);
  return [...out];
}

/** A page is the same whatever follows the "?", so it is saved under its path alone. */
const pageKey = (path) => (path.endsWith('/') ? path : `${path}/`);

/** What a failed or broken-off download throws (which of these depends on the browser and on how far it got). */
const NOT_ARRIVED = ['TypeError', 'NetworkError', 'AbortError'];

/** Save a page, once all its files are saved. Throws when one of them cannot be had: the older copy then stays. */
async function savePage(key, res) {
  const html = await res.clone().text();
  const statics = await caches.open(STATIC);
  await Promise.all(
    staticAssetsIn(html).map(async (file) => {
      if (await statics.match(file)) return;
      const a = await fetch(file);
      if (!a.ok) throw new TypeError(`${file}: ${a.status}`);
      await statics.put(file, a);
    }),
  );
  await (await caches.open(PAGES)).put(key, res);
}

/** The saved copy of this page, if all its files are saved too (an older worker saved pages without waiting for them). */
async function savedPage(key) {
  const hit = await (await caches.open(PAGES)).match(key);
  if (!hit) return undefined;
  const statics = await caches.open(STATIC);
  const files = await Promise.all(staticAssetsIn(await hit.clone().text()).map((file) => statics.match(file)));
  return files.every(Boolean) ? hit : undefined;
}

/** Save the CORE pages and their files (and the CASE_LAW pages if this phone has them). Best effort: what fails keeps its older copy and is tried again next time. */
async function saveCore() {
  const pages = await caches.open(PAGES);
  let all = true;
  for (const path of [...CORE, ...CASE_LAW]) {
    if (!CORE.includes(path) && !(await pages.match(path))) continue;
    try {
      const res = await fetch(path, { cache: 'no-cache' });
      if (res.ok) await savePage(path, res);
      else if (res.status !== 404) all = false;
    } catch {
      all = false;
    }
  }
  if (!all) return;
  await pages.put(SAVED_AT, new Response(String(Date.now())));
  await dropOldFiles();
}

let refreshing = null;
/** Bring the CORE pages up to date when that was last done over half a day ago, so fixes reach offline use too. */
function refreshCore() {
  if (!refreshing) {
    refreshing = (async () => {
      const at = await (await caches.open(PAGES)).match(SAVED_AT);
      if (!at || Date.now() - Number(await at.text()) > HALF_DAY_MS) await saveCore();
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

/** Forget files of old releases: no saved page lists them, they are over a month old, and the site no longer has them. */
async function dropOldFiles() {
  const pages = await caches.open(PAGES);
  const statics = await caches.open(STATIC);
  const listed = new Set();
  for (const r of await pages.keys()) for (const file of staticAssetsIn(await (await pages.match(r)).text())) listed.add(file);
  for (const r of await statics.keys()) {
    const path = new URL(r.url).pathname;
    if (listed.has(path)) continue;
    const at = Date.parse((await statics.match(r)).headers.get('date') || '');
    if (!(at < Date.now() - MONTH_MS)) continue;
    const there = await fetch(path, { method: 'HEAD', cache: 'no-store' });
    if (there.status === 404) await statics.delete(r);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    saveCore()
      .catch(() => undefined)
      .then(async () => {
        // If the cache names ever change, the older worker and its pages stay until this one can open the app offline too.
        const names = await caches.keys().catch(() => []);
        if (names.some((k) => k.startsWith('lb-') && !k.startsWith(VERSION)) && !(await savedPage('/app/'))) throw new Error('Not everything was saved: trying again later');
        return self.skipWaiting();
      }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION) && !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(tidyPages)
      .catch(() => undefined)
      .then(() => self.clients.claim()),
  );
});

/** What older workers saved in ways this one does not: status pages, Next.js data files, and pages under an address with a "?". */
async function tidyPages() {
  const pages = await caches.open(PAGES);
  for (const r of await pages.keys()) {
    const url = new URL(r.url);
    if (url.pathname.startsWith('/status') || url.pathname.endsWith('/index.txt')) await pages.delete(r);
    else if (url.search) {
      const key = pageKey(url.pathname);
      if (!(await savedPage(key))) await pages.put(key, await pages.match(r));
      await pages.delete(r);
    }
  }
}

/** Until when the connection counts as too slow to wait for again: one tap must not wait twice. */
let slowUntil = 0;

/** The network's answer if it comes in time and is not a fault at the other end; else the saved copy, if there is one. */
async function newestOf(net, saved, wait = WAIT_MS) {
  if (!saved) return net;
  const late = {};
  const first = await Promise.race([net.catch(() => null), new Promise((done) => setTimeout(() => done(late), Date.now() < slowUntil ? 500 : wait))]);
  if (first === late) {
    slowUntil = Date.now() + 60000;
    // If it does arrive, the connection is slow and not dead: the next tap may wait as long as this one.
    net.then(() => (slowUntil = 0), () => undefined);
  }
  return first && first !== late && first.status < 500 && first.status !== 429 ? first : saved;
}

/** The data of a tapped page. An error makes Next.js open the address itself, which ends at the saved page (see the fetch listener). */
async function openData(event, key) {
  const net = fetch(event.request);
  const saved = await caches.match(key, { cacheName: PAGES }).catch(() => undefined);
  return newestOf(net, saved && Response.error(), DATA_WAIT_MS);
}

async function openPage(event, key) {
  const net = fetch(event.request);
  // A new page has arrived once its files have too: one without its scripts would stay a page of grey boxes.
  const ready = net.then(async (res) => {
    if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
      try {
        await savePage(key, res.clone());
      } catch (err) {
        // Not all of it arrived: a saved copy is better. Anything else (storage full) must not keep the new page from showing.
        if (err && NOT_ARRIVED.includes(err.name)) throw err;
      }
    }
    return res;
  });
  // Even when the saved copy is shown meanwhile, the newer one is saved for next time.
  event.waitUntil(ready.then((res) => (res.ok && key.startsWith('/app/') ? refreshCore() : undefined)).catch(() => undefined));
  const saved = await savedPage(key).catch(() => undefined);
  if (saved) return newestOf(ready, saved);
  try {
    return await net;
  } catch {
    return notSavedPage();
  }
}

const PAGE_NAMES = {
  '/app/': ['Dashboard', 'ڈیش بورڈ'],
  '/app/today/': ['Today', 'آج'],
  '/app/cases/': ['Cases', 'مقدمات'],
  '/app/cause-list/': ['Cause list', 'کاز لسٹ'],
  '/app/diary/': ['Diary', 'ڈائری'],
  '/app/tasks/': ['Deadlines & Tasks', 'میعادیں اور کام'],
  '/app/munshi/': ['Munshi Mode', 'منشی موڈ'],
};

/** Shown without internet for a page that was never saved, with links to those that were. */
async function notSavedPage() {
  const links = [];
  for (const path of Object.keys(PAGE_NAMES)) {
    const [en, ur] = PAGE_NAMES[path];
    if (await savedPage(path).catch(() => undefined)) links.push(`<li><a href="${path}">${en.replace('&', '&amp;')} · <span lang="ur">${ur}</span></a></li>`);
  }
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>No internet · Wakeel Pro</title>
<style>
body { margin: 0; background: #f4eee4; color: #3a2a1d; font: 16px/1.6 system-ui, sans-serif; }
main { max-width: 28rem; margin: 0 auto; padding: 3rem 1.25rem; }
h1 { font-size: 1.4rem; margin: 0 0 .5rem; }
[dir=rtl] { font-family: 'Noto Nastaliq Urdu', serif; line-height: 2.2; }
ul { list-style: none; margin: 1.5rem 0; padding: 0; }
li a, .again { display: block; margin: .5rem 0; padding: .7rem 1rem; border: 1px solid #e3d8c8; border-radius: .6rem; background: #fbf8f3; color: #7f5430; text-decoration: none; }
.again { text-align: center; background: #3a2a1d; color: #f4eee4; }
</style>
</head>
<body>
<main>
<h1>No internet</h1>
<p>This page is not saved on this device, so it needs the internet.${links.length ? ' These pages open without it:' : ''}</p>
<p dir="rtl" lang="ur">یہ صفحہ اس ڈیوائس پر محفوظ نہیں، اس لیے اس کے لیے انٹرنیٹ چاہیے۔${links.length ? ' یہ صفحے انٹرنیٹ کے بغیر بھی کھلتے ہیں:' : ''}</p>
<ul>${links.join('')}</ul>
<a class="again" href="">Try again · <span lang="ur">دوبارہ کوشش کریں</span></a>
</main>
</body>
</html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

async function cacheFirst(event, name) {
  const { request } = event;
  const cache = await caches.open(name).catch(() => null);
  const hit = cache && (await cache.match(request));
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && cache) event.waitUntil(cache.put(request, res.clone()).catch(() => undefined));
  return res;
}

/** A judgment's text: the newest (it may have been corrected), else the copy kept from the last time it was opened. */
async function openJudgment(event) {
  const { request } = event;
  const cache = await caches.open(JUDGMENTS).catch(() => null);
  const keep = async (res) => {
    await cache.put(request, res);
    const all = await cache.keys();
    for (const old of all.slice(0, Math.max(0, all.length - MAX_JUDGMENTS))) await cache.delete(old);
  };
  const net = fetch(request).then(async (res) => {
    if (res.ok && cache) await keep(res.clone()).catch(() => undefined);
    return res;
  });
  event.waitUntil(net.then((res) => (res.ok ? saveReader() : undefined)).catch(() => undefined));
  return newestOf(net, cache ? await cache.match(request) : undefined);
}

/** The pages that show a judgment, if they are not saved yet. */
async function saveReader() {
  for (const path of CASE_LAW) {
    if (await savedPage(path)) continue;
    const res = await fetch(path);
    if (res.ok) await savePage(path, res);
  }
}

/** A big list asked for by its version: the saved one is right for as long as the version is the same. */
async function openList(event) {
  const { request } = event;
  const cache = await caches.open(LISTS).catch(() => null);
  const hit = cache && (await cache.match(request));
  if (hit) return hit;
  let res;
  try {
    res = await fetch(request);
  } catch (err) {
    const older = cache && (await cache.match(request, { ignoreSearch: true }));
    if (older) return older;
    throw err;
  }
  if (res.ok && cache) {
    const copy = res.clone();
    event.waitUntil(
      cache
        .delete(request, { ignoreSearch: true })
        .then(() => cache.put(request, copy))
        .catch(() => undefined),
    );
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  // Client status links are network only: never cached, never served from cache (a revoked link must stop working).
  if (path === '/status' || path.startsWith('/status/')) return;
  const page = path.endsWith('/index.txt') ? path.slice(0, -'index.txt'.length) : '';
  if (path.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(event, STATIC));
  } else if (request.mode === 'navigate') {
    // When Next.js cannot fetch a page's data it opens the data file's own address as a page: send it to the page.
    if (page) event.respondWith(Response.redirect(url.origin + page + url.search, 302));
    else event.respondWith(openPage(event, pageKey(path)));
  } else if (page) {
    event.respondWith(openData(event, page));
  } else if (/^\/(fonts|brand)\//.test(path)) {
    event.respondWith(cacheFirst(event, LOOK));
  } else if (JUDGMENT.test(path)) {
    event.respondWith(openJudgment(event));
  } else if (url.searchParams.has('v') && /^\/(caselaw|statutes)\//.test(path)) {
    event.respondWith(openList(event));
  }
});

// Hearing reminders (Web Push, see src/lib/push.ts). The message says how many hearings and where, never who.
self.addEventListener('push', (event) => {
  let note = {};
  try {
    note = event.data ? event.data.json() : {};
  } catch {
    note = { body: event.data ? event.data.text() : '' };
  }
  const title = typeof note.title === 'string' && note.title ? note.title : 'Wakeel Pro';
  const url = typeof note.url === 'string' && note.url.startsWith('/') ? note.url : '/app/today/';
  const tag = typeof note.tag === 'string' && note.tag ? note.tag : undefined;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof note.body === 'string' ? note.body : '',
      tag,
      // The morning note replaces the evening one of the same day, and must still sound. (Without a tag this is not allowed.)
      renotify: !!tag,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Only pages of this site: a link like //other-site or https://other-site falls back to Today.
  let url = new URL('/app/today/', self.location.origin).href;
  try {
    const u = new URL((event.notification.data && event.notification.data.url) || '/app/today/', self.location.origin);
    if (u.origin === self.location.origin) url = u.href;
  } catch (e) {
    /* keep Today */
  }
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (open) return open.focus().then((c) => (c && 'navigate' in c ? c.navigate(url) : undefined));
      return self.clients.openWindow(url);
    }),
  );
});

// The browser dropped this phone's push address: take a new one. The server learns it when reminders are turned on again;
// until then the app says they have stopped (src/components/shell/RemindersStopped.tsx).
self.addEventListener('pushsubscriptionchange', (event) => {
  const options = !event.newSubscription && event.oldSubscription && event.oldSubscription.options;
  if (options) event.waitUntil(self.registration.pushManager.subscribe(options).catch(() => undefined));
});
