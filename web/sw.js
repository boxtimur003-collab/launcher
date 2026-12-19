/* global self, caches, URL, location, fetch */
// Оболочка сайта кэшируется, чтобы он открывался мгновенно и работал как приложение.
// Данные (Firebase, Modrinth) всегда идут по сети.
const CACHE = 'timurcalls-web-v2';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.webmanifest', 'icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // сначала сеть, при её отсутствии кэш: обновления сайта появляются сразу
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request).then((r) => r || caches.match('./'))));
});
