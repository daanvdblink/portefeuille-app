// Offline: eerst het netwerk, anders de laatst bewaarde versie.
const CACHE = 'portefeuille-v1';
self.addEventListener('install', (e) => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin && url.hostname !== 'cdn.jsdelivr.net') return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const sleutel = url.origin === location.origin ? url.pathname : e.request.url; // zonder ?v= en ?t=
    try {
      const r = await fetch(e.request);
      if (r.ok) c.put(sleutel, r.clone());
      return r;
    } catch (err) {
      const oud = await c.match(sleutel);
      if (oud) return oud;
      throw err;
    }
  })());
});
