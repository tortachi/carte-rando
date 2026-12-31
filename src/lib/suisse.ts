// Carte nationale suisse (swisstopo), là où le Plan IGN s'arrête. À l'écran avec du réseau seulement : le droit de la garder hors ligne n'est pas confirmé.
import { lireAdressePlan } from './espagne';

const SERVICE = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857';
/** Hors de Suisse, le service répond par une image vide de 668 octets. */
const VIDE_OCTETS = 1000;

/** Adresse de la même image chez swisstopo ; null loin de la Suisse. */
export function relaisSuisse(url: string): string | null {
  const t = lireAdressePlan(url);
  if (!t || t.z > 18) return null;
  const [lon, lat] = t.centre;
  return lon < 5.9 || lon > 10.6 || lat < 45.8 || lat > 47.85 ? null : `${SERVICE}/${t.z}/${t.x}/${t.y}.jpeg`;
}

/** Image suisse, si l'endroit en a une ; sinon l'appli dessine la sienne. */
export async function imageSuisse(url: string): Promise<Blob | null> {
  const relais = relaisSuisse(url);
  if (!relais) return null;
  try {
    const r = await fetch(relais, { signal: AbortSignal.timeout(10_000) });
    const blob = r.ok && r.headers.get('content-type')?.startsWith('image/') ? await r.blob() : null;
    return blob && blob.size > VIDE_OCTETS ? blob : null;
  } catch {
    return null; // sans réseau : la carte dessinée prend la suite
  }
}
