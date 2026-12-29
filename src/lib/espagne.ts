// Le Plan IGN s'arrête à la frontière : côté espagnol et andorran, la carte topographique de l'IGN espagnol prend le relais.
// Licence CC BY 4.0, conservation hors ligne permise.
import type { Position } from '../types';

const SERVICE = 'https://www.ign.es/wmts/mapa-raster?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=MTN&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&FORMAT=image/jpeg';

/** Tuile demandée au Plan IGN ; null pour toute autre adresse. */
export function lireAdressePlan(url: string): { z: number; x: number; y: number; centre: Position } | null {
  if (!url.includes('LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&')) return null;
  const lire = (cle: string) => Number(new RegExp(`[?&]${cle}=(\\d+)(?:&|$)`).exec(url)?.[1] ?? NaN);
  const [z, x, y] = [lire('TILEMATRIX'), lire('TILECOL'), lire('TILEROW')];
  if (![z, x, y].every(Number.isInteger)) return null;
  const n = 2 ** z;
  return { z, x, y, centre: [((x + 0.5) / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI] };
}

/** Même image chez l'IGN espagnol, si le Plan IGN n'en a pas et que l'endroit est dans la péninsule Ibérique ; sinon null. */
export function relaisEspagnol(url: string): string | null {
  const t = lireAdressePlan(url);
  if (!t) return null;
  const [lon, lat] = t.centre;
  if (lon < -9.6 || lon > 4.5 || lat < 35.9 || lat > 43.9) return null;
  return `${SERVICE}&TILEMATRIX=${t.z}&TILECOL=${t.x}&TILEROW=${t.y}`;
}
