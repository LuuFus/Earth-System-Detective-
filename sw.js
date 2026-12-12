// Earth System Detective service worker: keeps what the site has already loaded, so the globe, the
// maps and their layers come back at once — when a layer is switched off and on again, and on the
// next visit:
// - map tiles and photos from NASA GIBS, OpenStreetMap, OpenFreeMap, RainViewer and Wikimedia;
// - the site's own code (its file names change with every change, so a cached copy is never stale);
// - the site's data files (war events, borders, cities, weapons…), kept for one version of the
//   site: the page registers this worker with its version (`?v=`), and a new version starts with
//   an empty data cache.
// Live data (weather, fires, air: refreshed every hour) and the pages themselves always go to the
// network.

const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const TILES = 'esd-tiles-v1';
const CODE = 'esd-code-v1';
const DATA = `esd-data-${VERSION}`;
const TILE_LIMIT = 3000;
const CODE_LIMIT = 200;
const HOSTS = [
  'gibs.earthdata.nasa.gov',
  'gibs-a.earthdata.nasa.gov',
  'gibs-b.earthdata.nasa.gov',
  'gibs-c.earthdata.nasa.gov',
  'tile.openstreetmap.org',
  's3.amazonaws.com',
  'tilecache.rainviewer.com',
  'upload.wikimedia.org',
  'thumb.wikimedia.org',
  'tiles.openfreemap.org',
];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      // The data of older versions goes; tiles and code stay.
      for (const name of await caches.keys()) if (name.startsWith('esd-data-') && name !== DATA) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);

const added = new Map();
async function trim(cache, name, limit) {
  const n = (added.get(name) || 0) + 1;
  added.set(name, n);
  if (n % 100 !== 0) return;
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
}

/** From the cache if there, else from the network, keeping a good answer. Any trouble: the network. */
function cacheFirst(req, name, limit) {
  return caches
    .open(name)
    .then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && (res.type === 'cors' || res.type === 'basic')) {
        cache.put(req, res.clone()).catch(() => undefined);
        if (limit) trim(cache, name, limit);
      }
      return res;
    })
    .catch(() => fetch(req));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const path = url.pathname;
    if (path.includes('/assets/')) return e.respondWith(cacheFirst(req, CODE, CODE_LIMIT));
    if (path.includes('/data/live/')) return;
    if (path.includes('/data/') || path.includes('/img/')) return e.respondWith(cacheFirst(req, DATA, 0));
    return;
  }
  // GIBS "best" tiles of a dated layer never change; OSM and radar tiles change slowly.
  if (HOSTS.includes(url.hostname)) e.respondWith(cacheFirst(req, TILES, TILE_LIMIT));
});
