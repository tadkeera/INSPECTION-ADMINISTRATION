/* __APP_BASE__ */
/* __PRECACHE_MANIFEST__ */
const APP_BASE = self.__APP_BASE__ || '/';
const INDEX_PATH = `${APP_BASE}index.html`;
const MANIFEST_PATH = `${APP_BASE}manifest.webmanifest`;
const CACHE_PREFIX = 'med-inspection-shell-';
const CACHE_NAME = `${CACHE_PREFIX}v1`;
const APP_SHELL = self.__PRECACHE_MANIFEST__ || [APP_BASE, INDEX_PATH, MANIFEST_PATH];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch((error) => {
        console.error('App shell cache failed', error);
        throw error;
      }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(INDEX_PATH, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || (await caches.match(INDEX_PATH)) || Response.error()),
    );
    return;
  }

  const isShellAsset = APP_SHELL.includes(url.pathname) || url.pathname === MANIFEST_PATH;
  if (!isShellAsset) return;
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
      return response;
    })),
  );
});
