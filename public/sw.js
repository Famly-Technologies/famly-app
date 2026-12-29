/* Famly service worker.
 *
 * Purpose: make the web app installable and let it open without a connection.
 * This worker only ever caches this origin's app shell and build files. Requests to other
 * origins (Supabase, RevenueCat, Stripe) are never intercepted, so family and
 * financial data is never written to this cache.
 */
const SHELL_CACHE = 'famly-shell-v1';
const STATIC_CACHE = 'famly-static-v1';
// Written by the app itself (src/services/photos.web.ts); listed so it is not deleted here.
const PHOTO_CACHE = 'famly-photos-v1';
const STATIC_LIMIT = 80;
const SHELL = ['/', '/manifest.json', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL_CACHE, STATIC_CACHE, PHOTO_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Build output: file names carry a content hash, so a cached copy never goes stale. */
function isHashedAsset(url) {
  return url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/');
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - STATIC_LIMIT; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages: always try the network so a new deploy is picked up; fall back to the
  // cached shell offline (every route is the same index.html in a single-page app).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(SHELL_CACHE).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/').then((r) => r || Response.error())),
    );
    return;
  }

  if (isHashedAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              void caches.open(STATIC_CACHE).then((c) => c.put(request, copy).then(() => trim(c)));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Anything else on this origin (manifest, icons): network first, cache as fallback.
  event.respondWith(fetch(request).catch(() => caches.match(request).then((r) => r || Response.error())));
});
