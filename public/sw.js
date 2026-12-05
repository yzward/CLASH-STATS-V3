// Clash Ref service worker: keeps the app shell available with no wifi.
// Pages: network first, cached copy when offline. Static assets: cache first. API calls: never cached.
const CACHE = 'clash-ref-v2';
const SHELL = ['/', '/offline', '/offline/match', '/sync'];

async function precache() {
  const cache = await caches.open(CACHE);
  for (const url of SHELL) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const html = await res.clone().text();
      await cache.put(url, res);
      // Also grab the JS/CSS each page needs, so the first offline load works.
      const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]);
      await Promise.all(assets.map((a) => cache.add(a).catch(() => {})));
    } catch {}
  }
  for (const a of ['/icon.svg', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest']) await cache.add(a).catch(() => {});
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;

  if (url.pathname.startsWith('/_next/static/') || /\.(png|svg|webmanifest)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && SHELL.includes(url.pathname)) caches.open(CACHE).then((c) => c.put(url.pathname, res.clone()));
          return res;
        })
        .catch(async () => (await caches.match(url.pathname)) || (await caches.match('/offline')) || Response.error()),
    );
  }
});
