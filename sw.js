// Hors ligne : l'appli est gardée à l'installation, les cartes d'une rando sont mises en cache par la page.
const APPLI = 'rando-appli-v2';
const FICHIERS = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css', 'js/app.js', 'js/sejour.js', 'js/marche.js',
  'js/geo.js', 'js/sources.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'icons/icone-192.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(APPLI).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(n => Promise.all(n.filter(x => x.startsWith('rando-appli-') && x !== APPLI).map(x => caches.delete(x))))
  .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'data.geopf.fr' && u.pathname === '/wmts') {
    // Carte téléchargée d'abord : instantané et sans réseau.
    e.respondWith(caches.match(e.request.url, { ignoreVary: true }).then(r => r || fetch(e.request)));
  } else if (u.origin === location.origin) {
    // Code de l'appli : le réseau s'il répond, sinon la copie gardée.
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const copie = r.clone(); caches.open(APPLI).then(c => c.put(e.request, copie)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  }
});
