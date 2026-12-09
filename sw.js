self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  // Revalidate the release number on launch. Unity can reuse the versioned game files.
  const network = request.mode === 'navigate'
    ? fetch(request, { cache: 'no-cache' })
    : fetch(request);
  event.respondWith(network.catch(async error => {
    const saved = await caches.match(request);
    if (saved) return saved;
    throw error;
  }));
});
