// Keeps the whole game in the browser, so that it opens and plays against bots without a connection.
// scripts/build.mjs fills in the version and the files, and leaves it in dist/.
const CACHE = 'wts-__VERSION__';
const FILES = [/* FILES */];
/** What to ask for: a folder rather than its index.html, which some servers redirect. */
const address = (f) => new URL(f.replace(/(^|\/)index\.html$/, '$1') || './', self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // All or nothing: half a game is no use.
      await cache.addAll(FILES.map((f) => new Request(address(f), { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith('wts-') && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

/** The page from the server if it answers soon, to get new versions; otherwise the saved one. */
async function page(request) {
  const url = new URL(request.url);
  const saved = await caches.match(url.origin + url.pathname.replace(/index\.html$/, ''));
  if (!saved) return fetch(request);
  try {
    const fresh = await Promise.race([fetch(request), new Promise((_, no) => setTimeout(no, 2500))]);
    return fresh.ok ? fresh : saved;
  } catch {
    return saved;
  }
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.mode === 'navigate') e.respondWith(page(request));
  else e.respondWith(caches.match(request, { ignoreSearch: true }).then((r) => r ?? fetch(request)));
});
