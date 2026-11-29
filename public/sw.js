/* Wakeel Pro offline cache.
 * - /_next/static/ (hashed, immutable): cache-first.
 * - Page navigations: network-first, falling back to the last cached copy (or the dashboard shell).
 * - Cross-origin requests and non-GET requests are left alone.
 * - /status/ (public client status links): network only, never cached.
 * - The Smart search model's own cache (src/lib/semantic/protocol.ts) survives updates: it is a one-time download.
 */
const VERSION = 'lb-v2';
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const FALLBACK = '/app/';
const KEEP = ['wakeel-smart-search'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then((c) => c.add(FALLBACK))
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
