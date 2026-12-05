// Homefolio App-Shell Service Worker (Subpath-aware for /homefolio/)
// Security note (PRD Section 7): Offline caching is strictly limited to static
// app-shell assets. Sensitive financial records, Firestore streams, Google Drive
// files, and responses marked Cache-Control: no-store are NEVER cached.

const SHELL_CACHE = 'homefolio-shell-v2';
const BASE_PATH = new URL('./', self.location.href).pathname;
const SHELL_ASSETS = [
  BASE_PATH,
  `${BASE_PATH}index.html`,
  `${BASE_PATH}manifest.webmanifest`,
  `${BASE_PATH}icons/icon.svg`,
  `${BASE_PATH}icons/icon-maskable.svg`,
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

  // Never intercept cross-origin, out-of-scope, or cloud API requests
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE_PATH)) return;
  if (BLOCKED_HOST_FRAGMENTS.some((frag) => url.hostname.includes(frag))) return;
  if (url.pathname.startsWith(`${BASE_PATH}api/`)) return;

  // Navigation requests: network-first, fall back to cached app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(`${BASE_PATH}index.html`))
    );
    return;
  }

  // Only cache known static shell extensions within this app's base path
  const isStaticAsset =
    SHELL_ASSETS.includes(url.pathname) ||
    url.pathname.startsWith(`${BASE_PATH}assets/`) ||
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
