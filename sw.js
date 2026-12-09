const CACHE_NAME = 'gestionpro-pwa-v14';
const APP_SHELL_URLS = [
    './',
    './index.html',
    './manifest.webmanifest',
    './logo-sion.png',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_SHELL_URLS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    const url = new URL(req.url);

    if (req.method !== 'GET' || !url.protocol.startsWith('http')) {
        return;
    }

    // Ne jamais mettre en cache les appels API / Supabase REST
    if (url.pathname.startsWith('/api/') || url.hostname.endsWith('supabase.co')) {
        return;
    }

    // Navigation SPA : réseau d'abord avec repli sur index.html en cache
    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res && res.status === 200) {
                        const copy = res.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
                    }
                    return res;
                })
                .catch(() => caches.match('./index.html'))
        );
        return;
    }

    // Ressources statiques (images, icônes, polices, CDN JS) : cache d'abord, sinon réseau
    event.respondWith(
        caches.match(req).then((cached) => {
            if (cached) {
                fetch(req).then((res) => {
                    if (res && (res.status === 200 || res.type === 'opaque')) {
                        caches.open(CACHE_NAME).then((cache) => cache.put(req, res.clone()));
                    }
                }).catch(() => {});
                return cached;
            }
            return fetch(req).then((res) => {
                if (res && (res.status === 200 || res.type === 'opaque')) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
                }
                return res;
            });
        })
    );
});
