// Service worker of the installable app (docs/app/). It does two things and nothing else: it keeps the app's own files
// on the device so Lawha opens without internet, and it takes a spreadsheet handed over by the phone's share menu.
// No user data is ever sent: a shared file is put in this device's cache for the page to pick up, then deleted.
// "2.0.0-99162b1d1a65" is replaced by scripts/build-app.mjs, so every build is a new worker with a new cache.
'use strict';
const CACHE = 'lawha-app-__HASH__';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('lawha-app-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// The page asks for the new version once the user has said yes.
self.addEventListener('message', (e) => { if (e.data === 'activate') self.skipWaiting(); });

async function takeSharedFile(request) {
  try {
    const file = (await request.formData()).get('file');
    if (file && typeof file === 'object' && file.size) {
      const c = await caches.open('lawha-shared');
      await c.put('file', new Response(file, { headers: { 'X-File-Name': encodeURIComponent(file.name || 'data.xlsx') } }));
      return Response.redirect('./?shared=1', 303);
    }
  } catch (_) { /* opens the app without the file */ }
  return Response.redirect('./', 303);
}
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) { e.respondWith(takeSharedFile(e.request)); return; }
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? await c.match('./index.html') : null);
    return hit || fetch(e.request);
  }));
});
