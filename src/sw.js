// Service worker. La construction remplace les trois constantes ci-dessous (voir vite.config.ts).
// Les tuiles d'une randonnée sont dans IndexedDB ; ici, on garde l'appli et les tuiles vues récemment.
const VERSION = '__VERSION__';
const FICHIERS = __FICHIERS__;
const HOTE_TUILES = '__HOTE_TUILES__';
const APPLI = `carte-rando-appli-${VERSION}`;
const TUILES = 'carte-rando-tuiles-vues';
const MAX_TUILES_VUES = 400;

self.addEventListener('install', (e) => {
  // « reload » : ne pas reprendre dans le cache HTTP du navigateur une page de la version précédente.
  e.waitUntil(
    caches.open(APPLI).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((noms) => Promise.all(noms
        // « rando-appli- » : l'appli d'avant. Ses randos et ses cartes, rangées ailleurs, ne sont pas touchées.
        .filter((n) => (n.startsWith('carte-rando-appli-') || n.startsWith('rando-appli-')) && n !== APPLI)
        .map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function tuile(requete) {
  const cache = await caches.open(TUILES);
  const gardee = await cache.match(requete, { ignoreVary: true });
  if (gardee) return gardee;
  const reponse = await fetch(requete);
  if (reponse.ok) {
    // Téléphone plein : l'image s'affiche quand même, elle n'est simplement pas gardée.
    try {
      await cache.put(requete, reponse.clone());
      const cles = await cache.keys();
      await Promise.all(cles.slice(0, Math.max(0, cles.length - MAX_TUILES_VUES)).map((k) => cache.delete(k)));
    } catch { /* rien à faire */ }
  }
  return reponse;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Les téléchargements du worker (fetch) vont dans IndexedDB : inutile de les garder deux fois.
  if (url.hostname === HOTE_TUILES && e.request.destination === 'image') {
    e.respondWith(tuile(e.request));
  } else if (url.origin === self.location.origin) {
    // L'appli : la copie gardée d'abord, pour démarrer vite et sans réseau.
    // « ignoreVary » : sinon un serveur qui répond « Vary: Origin » empêche de retrouver le JS et le CSS.
    // Seulement dans le cache de cette version : d'autres caches de la même adresse peuvent contenir de vieilles pages.
    e.respondWith(caches.open(APPLI).then((c) => c.match(e.request, { ignoreSearch: true, ignoreVary: true })).then((r) => r ?? fetch(e.request)));
  }
});
