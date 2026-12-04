// Homefolio App-Shell Service Worker
// Security note (PRD Section 7): Offline caching is strictly limited to static
// app-shell assets. Sensitive financial records, Firestore streams, Google Drive
// files, and responses marked Cache-Control: no-store are NEVER cached.

const SHELL_CACHE = 'homefolio-shell-v1';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-maskable.svg',
];

const BLOCKED_HOST_FRAGMENTS = [
  'googleapis.com',
  'firebaseio.com',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept cross-origin or cloud API requests
  if (url.origin !== self.location.origin) return;
  if (BLOCKED_HOST_FRAGMENTS.some((frag) => url.hostname.includes(frag))) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests: network-first, fall back to cached app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Only cache known static shell extensions
  const isStaticAsset =
    SHELL_ASSETS.includes(url.pathname) ||
    url.pathname.startsWith('/assets/') ||
    /\.(?:js|css|svg|png|webp|woff2)$/.test(url.pathname);

  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request).then((response) => {
        const cacheControl = response.headers.get('Cache-Control') || '';
        if (
          response.ok &&
          response.type === 'basic' &&
          !cacheControl.includes('no-store') &&
          !cacheControl.includes('private')
        ) {
          const clone = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(request, clone));
        }
        return response;
      });
      return cached || networkFetch;
    })
  );
});
