// Saves the whole app for offline use. Bump VERSION with every change
// (here and in js/main.js) or phones will keep the old one.
const VERSION = '1.0.0';
const CACHE = `affirmations-${VERSION}`;
const FILES = [
  './',
  'manifest.webmanifest',
  'css/app.css',
  'js/main.js',
  'js/affirmations.js',
  'js/armor.js',
  'js/day.js',
  'js/storage.js',
  'js/games/common.js',
  'js/games/ember.js',
  'js/games/fog.js',
  'js/games/kintsugi.js',
  'js/games/neon.js',
  'js/games/radio.js',
  'js/games/release.js',
  'js/games/sunrise.js',
  'assets/icons/icon-180.png',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('affirmations-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'activate') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const wanted = request.mode === 'navigate' ? './' : request;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(wanted, { ignoreSearch: true }) ?? fetch(request);
  })());
});
