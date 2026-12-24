/* VFX Shot Notes service worker: keeps the app working offline on set.
   Serves from cache first, then refreshes the cache in the background (bypassing the HTTP cache) so updates arrive quickly. */
const CACHE = 'vfx-shot-notes-v170';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'vendor/html2canvas.min.js', 'vendor/jspdf.umd.min.js', 'convert.js',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data && e.data.ask === 'version' && e.ports[0]) e.ports[0].postMessage({version: CACHE.replace(/\D+/g, '')}); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, {ignoreSearch: true}) || (req.mode === 'navigate' ? await cache.match('index.html') : null);
    const fresh = fetch(req, {cache: 'no-cache'}).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (cached) { e.waitUntil(fresh); return cached; }
    return (await fresh) || new Response('Offline', {status: 503});
  }));
});
