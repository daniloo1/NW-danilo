const CACHE_NAME = 'nw-danilo-v3';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(['./manifest.webmanifest']))
      .catch(() => {}),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never intercept Supabase API / Edge Functions or external origins
  if (url.origin !== self.location.origin) return;

  // Network-first with HTTP cache bypass for HTML / navigation so deploys are picked up immediately
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/')
  ) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok && res.status === 200) {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(req, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req)),
    );
    return;
  }

  // Cache-first for hashed static assets — STRICTLY never cache 404 or HTML error responses
  if (url.pathname.includes('/assets/')) {
    const isCodeAsset =
      url.pathname.endsWith('.js') ||
      url.pathname.endsWith('.mjs') ||
      url.pathname.endsWith('.css');

    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) {
          const cachedType = cached.headers.get('content-type') || '';
          if (cached.ok && (!isCodeAsset || !cachedType.includes('text/html'))) {
            return cached;
          }
        }
        return fetch(req).then((res) => {
          const resType = res.headers.get('content-type') || '';
          const validAsset = res.ok && res.status === 200 && (!isCodeAsset || !resType.includes('text/html'));
          if (validAsset) {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(req, copy))
              .catch(() => {});
          }
          return res;
        });
      }),
    );
  }
});
