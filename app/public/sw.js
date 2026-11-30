// SafePlate service worker: lets Chrome install the website as an app.
// It caches nothing (the app always loads fresh); it only shows a friendly page when offline.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;text-align:center;padding:40px;color:#0F5132"><h2>You are offline</h2><p>Connect to the internet and open SafePlate again.</p></body>',
    { headers: { 'Content-Type': 'text/html' } })))
})
