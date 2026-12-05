/* Ruta360 service worker: the app and the San Joaquin County map work offline. */
const SHELL = 'ruta360-shell-v53', TILES = 'ruta360-tiles-v2', MAPC = 'ruta360-map-v1';
const MAPS = ['map/california.pmtiles', 'map/region.pmtiles'];
const FILES = ['./', 'index.html', 'css/app.css?v=53', 'js/app.js?v=53', 'js/i18n.js?v=53', 'data/stores.js?v=53', 'config.js?v=53',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/leaflet-heat.js', 'vendor/protomaps-leaflet.js', 'vendor/supabase.js',
  'icons/icon.svg', 'logos/food4less.png', 'logos/ranchosanmiguel.png', 'logos/savemart.png', 'logos/costless.png', 'logos/lasuperior.png', 'logos/foodmaxx.png', 'logos/groceryoutlet.png', 'logos/maxxvalue.png', 'logos/totalwine.png', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'manifest.webmanifest', 'sounds/chat.mp3', 'sounds/chat-boss.mp3', 'sounds/chat-bossb.mp3', 'sounds/chat-dev.mp3', 'sounds/complete.mp3', 'sounds/team-complete.mp3', 'sounds/alert.mp3'];
const mapUrl = f => new URL(f, self.registration.scope).href;
const blobs = {}; let saving = null;

// Save both offline map files; re-download when the monthly rebuild changes their size.
async function cacheMap() {
  if (saving) return saving;
  saving = (async () => {
    const c = await caches.open(MAPC);
    for (const f of MAPS) {
      const u = mapUrl(f), hit = await c.match(u);
      let size = null;
      try { const h = await fetch(u, { method: 'HEAD', cache: 'no-store' }); if (!h.ok) continue; size = +h.headers.get('content-length') || null; } catch { continue; }
      if (hit && (!size || +hit.headers.get('content-length') === size)) continue;
      const r = await fetch(u, { cache: 'no-store' });
      if (r.status === 200) { await c.put(u, r); delete blobs[u]; }
    }
  })().catch(() => {}).finally(() => { saving = null; });
  return saving;
}

self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, TILES, MAPC].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
  cacheMap();
});
self.addEventListener('message', e => { if (e.data === 'cache-map') e.waitUntil(cacheMap()); });

async function serveMap(req, u) {
  const c = await caches.open(MAPC);
  const hit = await c.match(u);
  if (!hit) { cacheMap(); return fetch(req); }
  if (!blobs[u]) blobs[u] = await hit.blob();
  const blob = blobs[u];
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return new Response(blob, { status: 200, headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': blob.size, 'Accept-Ranges': 'bytes' } });
  const start = +m[1], end = m[2] ? Math.min(+m[2], blob.size - 1) : blob.size - 1;
  return new Response(blob.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': 'application/octet-stream', 'Content-Length': String(end - start + 1),
    'Content-Range': `bytes ${start}-${end}/${blob.size}`, 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const mf = MAPS.find(f => u.origin === location.origin && u.pathname.endsWith('/' + f));
  if (mf) { e.respondWith(serveMap(e.request, mapUrl(mf))); return; }
  if (/supabase\.co|nominatim|photon|open-meteo|osrm/.test(u.hostname)) return;            // live data: always network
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

/* ---------- push notifications (sent by the Supabase Edge Function "notify") */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Ruta360', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Ruta360', {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    data: { url: d.url || './#team' }, vibrate: [80, 40, 80],
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const u0 = new URL(e.notification.data?.url || './', self.registration.scope); u0.searchParams.set('from', 'push'); const url = u0.href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if (c.url.startsWith(self.registration.scope)) { c.focus(); c.navigate(url).catch(() => {}); return; } }
    return self.clients.openWindow(url);
  }));
});
