/* Wakeel Pro offline cache.
 * - /_next/static/ (hashed, immutable): cache-first.
 * - Page navigations: network-first, falling back to the last cached copy (or the dashboard shell).
 * - On install, the pages a lawyer needs at court (CORE) are saved with the script and style files they list, so
 *   they open offline even if they were never visited online. The chamber's data is already kept on the device.
 * - Cross-origin requests and non-GET requests are left alone.
 * - /status/ (public client status links): network only, never cached.
 * - The Smart search model's own cache (src/lib/semantic/protocol.ts) survives updates: it is a one-time download.
 */
const VERSION = 'lb-v3';
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const FALLBACK = '/app/';
const KEEP = ['wakeel-smart-search'];
const CORE = ['/app/', '/app/today/', '/app/cases/', '/app/case/', '/app/cause-list/', '/app/diary/', '/app/deadlines/', '/app/clients/'];

/** The /_next/static/ script and style files a page's HTML loads. */
function staticAssetsIn(html) {
  const out = new Set();
  const re = /["'(](\/_next\/static\/[^"'()\s\\]+?\.(?:js|css))["')\\]/g;
  for (let m = re.exec(html); m; m = re.exec(html)) out.add(m[1]);
  return [...out];
}

/** Save the CORE pages and their files. Best effort: a page that fails is simply cached on its first visit. */
async function saveCore() {
  const pages = await caches.open(PAGES);
  const statics = await caches.open(STATIC);
  for (const path of CORE) {
    try {
      const res = await fetch(path, { cache: 'no-cache' });
      if (!res.ok) continue;
      const html = await res.clone().text();
      await pages.put(path, res);
      for (const asset of staticAssetsIn(html)) {
        if (!(await statics.match(asset))) {
          const a = await fetch(asset);
          if (a.ok) await statics.put(asset, a);
        }
      }
    } catch {
      /* offline during install: try on the next one */
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    saveCore()
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION) && !KEEP.includes(k)).map((k) => caches.delete(k))))
      // drop any status page an older worker may have cached
      .then(() => caches.open(PAGES))
      .then((c) => c.keys().then((reqs) => Promise.all(reqs.filter((r) => new URL(r.url).pathname.startsWith('/status')).map((r) => c.delete(r)))))
      .catch(() => undefined)
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function networkFirst(request) {
  const cache = await caches.open(PAGES);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put(request, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(request, { ignoreSearch: true })) || (await cache.match(FALLBACK));
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Client status links are network only: never cached, never served from cache (a revoked link must stop working).
  if (url.pathname === '/status' || url.pathname.startsWith('/status/')) return;
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(request));
  } else if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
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
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof note.body === 'string' ? note.body : '',
      tag: typeof note.tag === 'string' ? note.tag : undefined,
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
