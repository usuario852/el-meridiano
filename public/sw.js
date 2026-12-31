/* El Meridiano · service worker (v3.0):
   - Avisos Web Push («Edición lista» y «Última hora»).
   - Lectura offline real (Network-First + descarga explícita de edición en Cache Storage):
     sirve portada, /en-vivo, /normas, /para-ti y feeds públicos /api/dossiers incluso sin señal. */
const CACHE_NAME = 'meridiano-offline-v4';
const STATIC_CACHE = 'meridiano-static-v1';
const MAX_ENTRIES = 120;

/* Sin tope, cada nota y cada página abierta quedaban guardadas para siempre en el teléfono. */
async function store(req, res, name = CACHE_NAME) {
  const cache = await caches.open(name);
  await cache.put(req, res);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).map((k) => cache.delete(k)));
}

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== STATIC_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/descargas/')) return;
  /* Código y estilos con huella en el nombre: no cambian nunca. Sin ellos, la edición guardada abría sin poder tocar nada. */
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) event.waitUntil(store(req, res.clone(), STATIC_CACHE).catch(() => {}));
            return res;
          }),
      ),
    );
    return;
  }
  const isCacheableApi = url.pathname === '/api/dossiers';
  if (url.pathname.startsWith('/api/') && !isCacheableApi) return;

  if (req.mode === 'navigate' || isCacheableApi || url.pathname.startsWith('/brand/') || url.pathname.startsWith('/logos/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            event.waitUntil(store(req, copy).catch(() => {}));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || (!isCacheableApi ? caches.match('/') : new Response(JSON.stringify({ items: [], hasMore: false }), { headers: { 'Content-Type': 'application/json' } })))),
    );
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'El Meridiano', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'El Meridiano';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/brand/icon-192.png',
      badge: '/brand/icon-192.png',
      tag: data.tag || 'meridiano',
      renotify: Boolean(data.renotify),
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ('focus' in w) {
          w.navigate(url);
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
