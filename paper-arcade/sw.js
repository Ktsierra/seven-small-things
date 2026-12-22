// Keeps the console working with no connection at all: the games are on the paper anyway.
// Everything comes from the cache first, and a fresh copy is fetched for next time.
const CACHE = 'paper-arcade';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/main.js', 'js/games.js', 'js/lang.js', 'js/ops.js', 'js/font.js', 'js/machine.js', 'js/card.js', 'js/qr.js', 'js/print.js', 'js/scanner.js', 'js/decoder.js', 'js/speaker.js', 'vendor/jsQR.js', 'icons/192.png', 'icons/512.png'];
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !FONTS.includes(u.hostname))) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), kept = await cache.match(e.request, { ignoreSearch: u.origin === location.origin });
    const fresh = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!kept) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return kept;
  })());
});
