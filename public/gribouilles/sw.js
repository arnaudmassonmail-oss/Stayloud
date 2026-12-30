// GRIBOUILLES : le jeu marche même sans réseau (réseau d'abord, copie locale sinon).
const CACHE = 'gribouilles-v4';
const FILES = ['./', './index.html', './game.js', './art.js', './sound.js', './titan-one.woff2', './manifest.webmanifest', './hero.png', './vert.png', './bleu.png', './orange.png', './monstre-vert.png', './monstre-bleu.png', './monstre-orange.png', './rose.png', './monstre-rose.png', './icon-192.png', './icon-180.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith('gribouilles-') && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/gribouilles/')) return;
  e.respondWith(fetch(req).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html'))));
});
