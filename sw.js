/* Ruta360 service worker: the app and the San Joaquin County map work offline. */
const SHELL = 'ruta360-shell-v7', TILES = 'ruta360-tiles-v2', MAPC = 'ruta360-map-v1';
const MAPF = 'map/sanjoaquin.pmtiles';
const FILES = ['./', 'index.html', 'css/app.css?v=7', 'js/app.js?v=7', 'js/i18n.js?v=7', 'data/stores.js?v=7', 'config.js?v=7',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/leaflet-heat.js', 'vendor/protomaps-leaflet.js', 'vendor/supabase.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'manifest.webmanifest'];
const mapUrl = () => new URL(MAPF, self.registration.scope).href;
let mapBlob = null, saving = null;

async function cacheMap() {
  if (saving) return saving;
  saving = (async () => {
    const c = await caches.open(MAPC);
    if (await c.match(mapUrl())) return;
    const r = await fetch(mapUrl(), { cache: 'no-store' });
    if (r.status === 200) await c.put(mapUrl(), r);
  })().catch(() => {}).finally(() => { saving = null; });
  return saving;
}

self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, TILES, MAPC].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
  cacheMap();
});
self.addEventListener('message', e => { if (e.data === 'cache-map') e.waitUntil(cacheMap()); });

async function serveMap(req) {
  const c = await caches.open(MAPC);
  const hit = await c.match(mapUrl());
  if (!hit) { cacheMap(); return fetch(req); }
  if (!mapBlob) mapBlob = await hit.blob();
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return new Response(mapBlob, { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': mapBlob.size, 'Accept-Ranges': 'bytes' } });
  const start = +m[1], end = m[2] ? Math.min(+m[2], mapBlob.size - 1) : mapBlob.size - 1;
  return new Response(mapBlob.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': 'application/octet-stream', 'Content-Length': String(end - start + 1),
    'Content-Range': `bytes ${start}-${end}/${mapBlob.size}`, 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin && u.pathname.endsWith('/' + MAPF)) { e.respondWith(serveMap(e.request)); return; }
  if (/supabase\.co|nominatim|photon/.test(u.hostname)) return;            // live data: always network
  if (/tile\.openstreetmap\.org|arcgisonline\.com/.test(u.hostname)) {      // online fallback tiles: cache as you browse
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(SHELL).then(c => c.put(e.request, cp)); } return r; })
      .catch(() => caches.match(e.request).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : new Response('', { status: 404 })))));
  }
});
