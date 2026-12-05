/* Ruta360 service worker: app shell works offline; map tiles are cached as you browse. */
const SHELL = 'ruta360-shell-v1', TILES = 'ruta360-tiles-v1';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/i18n.js', 'data/stores.js', 'config.js',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/leaflet-heat.js', 'vendor/supabase.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/supabase\.co|nominatim|photon/.test(u.hostname)) return;            // live data: always network
  if (/basemaps\.cartocdn\.com|tile\.openstreetmap\.org|arcgisonline\.com/.test(u.hostname)) {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (u.origin === location.origin) {
    // network first so updates land right away; cache when offline
    e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(SHELL).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  }
});
