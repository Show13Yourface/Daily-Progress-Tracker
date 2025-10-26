// sw.js - simple cache-first with network fallback
const CACHE_NAME = 'daily-tracker-v1';
const ASSETS = [
    '/',
    '/index.html',
    '/app.js',
    '/manifest.json',
    // tailwind and chart.js are loaded from CDN; we still handle them via network-first so the app can update
];

// Install - cache app shell
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => {
            return cache.addAll(ASSETS).catch(err => {
                console.warn('Some assets failed to cache', err);
            });
        })
    );
    self.skipWaiting();
});

// Activate - cleanup old caches
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => Promise.all(
            keys.map(k => {
                if (k !== CACHE_NAME) return caches.delete(k);
            })
        ))
    );
    self.clients.claim();
});

// Fetch - cache-first for local resources, network-first for others
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);

    // For same-origin requests try cache first
    if (url.origin === location.origin) {
        event.respondWith(
            caches.match(event.request).then(cached => {
                if (cached) return cached;
                return fetch(event.request).then(resp => {
                    // optionally cache new same-origin files
                    if (event.request.method === 'GET') {
                        caches.open(CACHE_NAME).then(cache => cache.put(event.request, resp.clone()));
                    }
                    return resp;
                }).catch(() => {
                    // fallback for navigations
                    if (event.request.mode === 'navigate') {
                        return caches.match('/index.html');
                    }
                });
            })
        );
        return;
    }

    // For cross-origin (like CDN) use network-first then cache
    event.respondWith(
        fetch(event.request).then(resp => {
            return resp;
        }).catch(() => caches.match(event.request))
    );
});
