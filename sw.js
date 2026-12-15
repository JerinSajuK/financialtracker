// Offline support. App files are cached on install. Pages and code try the network first so updates
// arrive, then fall back to the cache when offline. Libraries and fonts never change, so they're cache-first.
const VERSION = 'ledger-v1';
const APP_FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'src/app.js', 'src/ui/kit.js', 'src/ui/overview.js', 'src/ui/spending.js', 'src/ui/wealth.js', 'src/ui/goals.js', 'src/ui/add.js', 'src/ui/settings.js',
  'src/lib/calc.js', 'src/lib/dates.js', 'src/lib/format.js', 'src/lib/parser.js', 'src/lib/importers.js', 'src/lib/db.js', 'src/lib/backup.js', 'src/lib/store.js', 'src/lib/demo.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
const VENDOR_FILES = [
  'vendor/preact-htm.mjs', 'vendor/xlsx.full.min.js', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs',
  'vendor/fonts/bricolage-500.woff2', 'vendor/fonts/bricolage-700.woff2', 'vendor/fonts/plex-400.woff2', 'vendor/fonts/plex-500.woff2', 'vendor/fonts/plex-600.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll([...APP_FILES, ...VENDOR_FILES])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function networkFirst(request) {
  return new Promise((resolve) => {
    let settled = false;
    const fallback = () => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'));
    const timer = setTimeout(() => fallback().then((hit) => { if (hit && !settled) { settled = true; resolve(hit); } }), 2500);
    fetch(request).then((res) => {
      if (res.ok) caches.open(VERSION).then((c) => c.put(request, res.clone()));
      clearTimeout(timer);
      if (!settled) { settled = true; resolve(res); }
    }).catch(() => {
      clearTimeout(timer);
      fallback().then((hit) => { if (!settled) { settled = true; resolve(hit || Response.error()); } });
    });
  });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/vendor/')) {
    event.respondWith(caches.match(event.request).then((hit) => hit || fetch(event.request)));
    return;
  }
  event.respondWith(networkFirst(event.request));
});
