// Service worker. La construction remplace les trois constantes ci-dessous (voir vite.config.ts).
// Les tuiles d'une randonnée sont dans IndexedDB ; ici, on garde l'appli et les tuiles vues récemment.
const VERSION = '__VERSION__';
const FICHIERS = __FICHIERS__;
const HOTE_TUILES = '__HOTE_TUILES__';
const PREFIXE = 'carte-rando-appli-';
const APPLI = `${PREFIXE}${VERSION}`;
const TUILES = 'carte-rando-tuiles-vues';
const MAX_TUILES_VUES = 400;
const RECUS = 'carte-rando-recus'; // le même nom que dans src/lib/recus.ts

self.addEventListener('install', (e) => {
  // « reload » : ne pas reprendre dans le cache HTTP du navigateur une page de la version précédente.
  e.waitUntil(installer().then(() => self.skipWaiting()));
});

/** Ce qui n'a pas changé se recopie de la version précédente : une mise à jour ne retélécharge que le reste. */
async function installer() {
  try {
    const cache = await caches.open(APPLI);
    await Promise.all(FICHIERS.map(async (f) => {
      const requete = new Request(f, { cache: 'reload' });
      const reponse = (await dejaGarde(requete)) ?? (await fetch(requete));
      if (!reponse.ok) throw new Error(`${f} : ${reponse.status}`);
      await cache.put(requete, reponse);
    }));
  } catch (e) {
    // À moitié installée, elle passerait pour la version précédente et chasserait la bonne.
    await caches.delete(APPLI);
    throw e;
  }
}

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((noms) => {
        // La version précédente reste : une page encore ouverte lui demandera peut-être la 3D ou les gares, sans réseau.
        const precedente = noms.filter((n) => n.startsWith(PREFIXE) && n !== APPLI).at(-1);
        // « rando-appli- » : l'appli d'avant. Ses randos et ses cartes, rangées ailleurs, ne sont pas touchées.
        return Promise.all(noms
          .filter((n) => (n.startsWith(PREFIXE) || n.startsWith('rando-appli-')) && n !== APPLI && n !== precedente)
          .map((n) => caches.delete(n)));
      })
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

const OPTIONS = { ignoreSearch: true, ignoreVary: true };
/** Le nom des fichiers de « assets » contient leur empreinte : celui d'une version précédente ne peut pas être confondu. */
async function dejaGarde(requete) {
  if (!requete.url.includes('/assets/')) return undefined;
  for (const n of await caches.keys()) {
    const garde = n.startsWith(PREFIXE) && (await (await caches.open(n)).match(requete, OPTIONS));
    if (garde) return garde;
  }
  return undefined;
}

async function fichier(requete) {
  try {
    const garde = await (await caches.open(APPLI)).match(requete, OPTIONS);
    if (garde) return garde;
    const ancien = await dejaGarde(requete);
    if (ancien) return ancien;
  } catch { /* cache illisible : le réseau reste */ }
  return fetch(requete);
}

/** Fichiers envoyés par « Partager » (Android, voir manifest.json) : mis de côté, puis lus par l'appli qui s'ouvre. */
async function recevoir(requete) {
  try {
    const fichiers = (await requete.formData()).getAll('fichiers').filter((f) => typeof f !== 'string');
    await caches.delete(RECUS);
    const cache = await caches.open(RECUS);
    for (const [i, f] of fichiers.entries()) await cache.put(`./recu-${i}`, new Response(f, { headers: { 'x-nom': encodeURIComponent(f.name) } }));
  } catch { /* téléphone plein, envoi illisible : l'appli s'ouvre et dit n'avoir rien reçu */ }
  return Response.redirect(new URL('./?recu', requete.url).href, 303);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/partage')) {
    e.respondWith(recevoir(e.request));
    return;
  }
  if (e.request.method !== 'GET') return;
  // Les téléchargements du worker (fetch) vont dans IndexedDB : inutile de les garder deux fois.
  if (url.hostname === HOTE_TUILES && e.request.destination === 'image') {
    e.respondWith(tuile(e.request));
  } else if (url.origin === self.location.origin) {
    // L'appli : la copie gardée d'abord, pour démarrer vite et sans réseau.
    // « ignoreVary » : sinon un serveur qui répond « Vary: Origin » empêche de retrouver le JS et le CSS.
    // Les pages, seulement dans le cache de cette version : d'autres caches de la même adresse peuvent en contenir de vieilles.
    e.respondWith(fichier(e.request));
  }
});
