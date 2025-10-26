const CACHE_NAME = 'daily-tracker-full-v1';
const ASSETS = [
    '/',
    '/index.html',
    '/app.js',
    '/manifest.json',
    // external libs (CDN) will be network-fetched
];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(ASSETS)).catch(() => { }));
    self.skipWaiting();
});

self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(keys => Promise.all(keys.map(k => (k !== CACHE_NAME) ? caches.delete(k) : null))));
    self.clients.claim();
});

self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (url.origin === location.origin) {
        event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(resp => {
            if (event.request.method === 'GET') caches.open(CACHE_NAME).then(c => c.put(event.request, resp.clone()));
            return resp;
        }).catch(() => caches.match('/index.html'))));
        return;
    }
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});

// Notification click handling
self.addEventListener('notificationclick', function (event) {
    event.notification.close();
    event.waitUntil(clients.matchAll({ type: 'window' }).then(clientList => {
        if (clientList.length > 0) return clientList[0].focus();
        return clients.openWindow('/');
    }));
});
