// Lire des coordonnées collées : décimales, degrés et minutes, ou lien d'une carte en ligne.
import type { Position } from '../types';

const valide = (lat: number, lon: number): Position | null => (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lon, lat] : null);

/** « 6.8, 45.4 » : longitude d'abord, comme dans certains fichiers. L'autre lecture tomberait loin de la France. */
const enFrance = (lat: number, lon: number): boolean => lat > 41 && lat < 51.5 && lon > -5.5 && lon < 10;

const NOMBRE = String.raw`(-?\d{1,3}(?:[.,]\d+)?)`;
const DEGRES = String.raw`(\d{1,3}(?:[.,]\d+)?)\s*°\s*(?:(\d{1,2}(?:[.,]\d+)?)\s*['’′]\s*)?(?:(\d{1,2}(?:[.,]\d+)?)\s*(?:"|”|″|''|’’)\s*)?`;
const lu = (s: string | undefined): number => Number((s ?? '0').replace(',', '.'));
const angle = (d: string | undefined, m: string | undefined, s: string | undefined, cote: string): number => (lu(d) + lu(m) / 60 + lu(s) / 3600) * (/[SWO]/i.test(cote) ? -1 : 1);

export function lireCoordonnees(texte: string): Position | null {
  let t = texte.trim();
  try {
    t = decodeURIComponent(t);
  } catch {
    // Un « % » qui n'est pas un code : on lit le texte tel quel.
  }
  // OpenStreetMap, puis Google Maps, Plans d'Apple et « geo: ». Les nombres y ont toujours un point.
  const osm = /mlat=(-?[\d.]+)&mlon=(-?[\d.]+)/.exec(t) ?? /#map=\d+(?:\.\d+)?\/(-?[\d.]+)\/(-?[\d.]+)/.exec(t)
    ?? /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(t) ?? /(?:geo:|@|[?&](?:q|ll|query|center|destination|daddr)=(?:loc:)?)(-?\d[\d.]*),\s*(-?\d[\d.]*)/.exec(t);
  if (osm) return valide(Number(osm[1]), Number(osm[2]));
  if (/^https?:/i.test(t)) return null;

  // 45°24'12"N 6°48'0"E ; N 45° 24.200 E 6° 48.000. « O » ou « W » : ouest.
  const apres = new RegExp(`^${DEGRES}([NS])[\\s,;]*${DEGRES}([EWO])$`, 'i').exec(t);
  if (apres) return valide(angle(apres[1], apres[2], apres[3], apres[4]!), angle(apres[5], apres[6], apres[7], apres[8]!));
  const avant = /^([NS])\s*(\d{1,2})°?\s*(\d{1,2}(?:[.,]\d+)?)?['’′]?[\s,;]*([EWO])\s*(\d{1,3})°?\s*(\d{1,2}(?:[.,]\d+)?)?['’′]?$/i.exec(t);
  if (avant) return valide(angle(avant[2], avant[3], undefined, avant[1]!), angle(avant[5], avant[6], undefined, avant[4]!));

  // Décimales : « 45.4, 6.8 », « 45,4 6,8 », « 45.4 N 6.8 E ». Sans virgule ni point, ce serait autre chose (un code postal).
  const simple = new RegExp(`^${NOMBRE}\\s*°?\\s*([NS])?\\s*[,;\\s]\\s*${NOMBRE}\\s*°?\\s*([EWO])?$`, 'i').exec(t);
  if (!simple || !/\d[.,]\d/.test(simple[1]!) || !/\d[.,]\d/.test(simple[3]!)) return null;
  const [lat, lon] = [lu(simple[1]) * (/s/i.test(simple[2] ?? '') ? -1 : 1), lu(simple[3]) * (/[wo]/i.test(simple[4] ?? '') ? -1 : 1)];
  return !simple[2] && !enFrance(lat, lon) && enFrance(lon, lat) ? valide(lon, lat) : valide(lat, lon);
}

export const direCoordonnees = ([lon, lat]: Position): string =>
  `${Math.abs(lat).toFixed(5).replace('.', ',')} ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(5).replace('.', ',')} ${lon < 0 ? 'O' : 'E'}`;
