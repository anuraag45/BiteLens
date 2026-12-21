const CACHE_NAME = 'bitelens-pwa-v6';
const shell = ['/', '/scan', '/compare', '/manifest.json', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('bitelens-pwa-') && key !== CACHE_NAME)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname.endsWith('.apk') || url.pathname.startsWith('/api/')) return;
  const product = url.origin === 'https://world.openfoodfacts.org';
  if (!product && url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Only fingerprinted bundles are immutable. Refresh documents and OCR data online.
    if (url.pathname.startsWith('/assets/')) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    try {
      const response = await fetch(request);
      if (response.status === 200 && !response.redirected) {
        try { await cache.put(request, response.clone()); } catch { /* Storage full */ }
      }
      return response;
    } catch {
      const hit = await cache.match(request);
      if (hit) return hit;
      if (request.mode !== 'navigate') return Response.error();
      const path = url.pathname.replace(/\.html$/, '').replace(/^\/index$/, '/');
      const page = await cache.match(path) || await cache.match(path + '.html');
      if (page) return page;
      return new Response('Offline. Reconnect to open this page or return to a previously visited page.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
