// Spectra Mini App v12.3.0 — Offline-First Static Cache (Stale-While-Revalidate)
// Strictly bypasses external APIs, Workers, SSE streams, Google Drive, HIBP & Telegram SDK.
const CACHE = 'spectra-miniapp-v1230';
const PRECACHE = [
  './',
  './index.html',
  './css/style.css?v=1230',
  './css/premium.css?v=1230',
  './css/themes.css?v=1230',
  './css/luxe.css?v=1230',
  './css/prestige.css?v=1230',
  './css/telegram-mobile.css?v=1230',
  './js/boot.js?v=1230',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE).catch(() => {})).catch(() => {})
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  const accept = req.headers.get('accept') || '';
  if (accept.includes('text/event-stream')) return;

  let url;
  try { url = new URL(req.url); } catch { return; }

  // Same-origin static assets only; never intercept Workers, APIs, Drive, HIBP or Telegram SDK
  if (url.origin !== self.location.origin) return;
  if (
    url.href.includes('workers.dev') ||
    url.href.includes('googleapis.com') ||
    url.href.includes('pwnedpasswords.com') ||
    url.href.includes('telegram.org') ||
    url.pathname.includes('/api/')
  ) {
    return;
  }

  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (res && res.ok && res.type === 'basic') {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached || Response.error());
        return cached || net;
      })
    )
  );
});
