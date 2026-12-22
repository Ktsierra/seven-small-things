// Keeps the console working with no connection at all: the games are on the paper anyway.
// Change the number when anything changes. A new version is fetched whole before it takes over,
// so there's never a mix of old and new files.
const CACHE = 'paper-arcade-3', FONT = 'paper-arcade-fonts';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/main.js', 'js/games.js', 'js/lang.js', 'js/ops.js', 'js/font.js', 'js/machine.js', 'js/card.js', 'js/qr.js', 'js/print.js', 'js/scanner.js', 'js/decoder.js', 'js/speaker.js', 'vendor/jsQR.js', 'icons/192.png', 'icons/512.png'];
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('paper-arcade') && k !== CACHE && k !== FONT) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), font = FONTS.includes(u.hostname);
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !font)) return;
  e.respondWith((async () => {
    const cache = await caches.open(font ? FONT : CACHE), kept = await cache.match(e.request, { ignoreSearch: !font }); if (kept) return kept;
    const r = await fetch(e.request); if (font && r.ok) cache.put(e.request, r.clone()); return r;
  })());
});
