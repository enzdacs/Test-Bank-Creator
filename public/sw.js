/* QuizMaster service worker
   - Same-origin files: network-first (so new deployments show up immediately), cache as offline fallback.
   - CDN libraries (Firebase, TinyMCE, jsPDF...): stale-while-revalidate so the app can open offline.
   - Netlify functions, Firebase/Firestore/Auth API calls: never cached.
   Bump CACHE_VERSION if you ever need to force-clear old caches. */
const CACHE_VERSION = 'qm-v2';
const SHELL = [
    './',
    'index.html',
    'login.html',
    'app.html',
    'manifest.webmanifest',
    'css/theme.css',
    'css/landing.css',
    'css/auth.css',
    'css/app.css',
    'js/landing.js',
    'js/ui.js',
    'js/firebase-config.js',
    'js/auth-manager.js',
    'js/database-manager.js',
    'js/login.js',
    'js/app.js',
    'assets/icons/icon.svg',
    'assets/icons/icon-192.png',
    'assets/icons/icon-512.png'
];
const CDN_HOSTS = ['www.gstatic.com', 'cdnjs.cloudflare.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => null))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);

    // Never touch API traffic
    if (url.pathname.startsWith('/.netlify/')) return;
    if (url.hostname.endsWith('googleapis.com') && !url.hostname.startsWith('fonts')) return;
    if (url.hostname.endsWith('firebaseio.com') || url.hostname.endsWith('firebaseapp.com')) return;

    if (url.origin === self.location.origin) {
        event.respondWith(networkFirst(req));
    } else if (CDN_HOSTS.includes(url.hostname)) {
        event.respondWith(staleWhileRevalidate(req));
    }
});

async function networkFirst(req) {
    const cache = await caches.open(CACHE_VERSION);
    try {
        const fresh = await fetch(req);
        if (fresh && fresh.ok) cache.put(req, fresh.clone());
        return fresh;
    } catch (err) {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') {
            const fallback = await cache.match('index.html');
            if (fallback) return fallback;
        }
        throw err;
    }
}

async function staleWhileRevalidate(req) {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(req);
    const network = fetch(req)
        .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
            return res;
        })
        .catch(() => null);
    return cached || (await network) || Response.error();
}
