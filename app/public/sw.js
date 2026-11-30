// SafePlate service worker: lets Chrome install the website as an app.
// It caches nothing: pages are always fetched fresh (skipping the phone's cache, so updates show at once);
// it only shows a friendly page when offline.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  e.respondWith(fetch(e.request.url, { cache: 'no-store', credentials: 'same-origin' }).catch(() => new Response(
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;text-align:center;padding:40px;color:#0F5132"><h2>You are offline</h2><p>Connect to the internet and open SafePlate again.</p></body>',
    { headers: { 'Content-Type': 'text/html' } })))
})
