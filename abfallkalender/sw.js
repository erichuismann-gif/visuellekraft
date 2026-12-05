/* Abfallkalender – Service Worker: Offline-Betrieb und Erinnerungen im Hintergrund */
importScripts('core.js');

const CACHE = 'abfallkalender-v1';
const ASSETS = ['./', 'index.html', 'styles.css', 'app.js', 'core.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/badge-96.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Stale-while-revalidate: sofort aus dem Cache, im Hintergrund aktualisieren
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => cached);
    return cached || net;
  }));
});

function check() {
  return AbfallCore.runReminderCheck((title, opts) => self.registration.showNotification(title, opts));
}

// Regelmäßige Prüfung im Hintergrund (Chrome/Edge auf Android, wenn die App installiert ist)
self.addEventListener('periodicsync', e => { if (e.tag === 'abfall-check') e.waitUntil(check()); });
self.addEventListener('sync', e => { if (e.tag === 'abfall-check') e.waitUntil(check()); });
self.addEventListener('push', e => e.waitUntil(check()));
self.addEventListener('message', e => { if (e.data && e.data.type === 'check') e.waitUntil(check()); });

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
