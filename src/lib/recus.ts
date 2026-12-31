// Fichiers envoyés à l'appli par « Partager » (Android) : le service worker les a mis de côté, on les reprend une fois.
import { noter } from './erreurs';

/** Les mêmes noms que dans src/sw.js. */
const CACHE = 'carte-rando-recus';
export const PARAMETRE_RECU = 'recu';

export async function prendreRecus(): Promise<File[]> {
  try {
    const cache = await caches.open(CACHE);
    const fichiers = await Promise.all((await cache.keys()).map(async (cle) => {
      const r = (await cache.match(cle))!;
      return new File([await r.blob()], decodeURIComponent(r.headers.get('x-nom') ?? 'recu'));
    }));
    await caches.delete(CACHE);
    return fichiers;
  } catch (e) {
    noter('fichier reçu', e);
    return [];
  }
}
