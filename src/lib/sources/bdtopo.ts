// Lecture de la BD TOPO (IGN, Licence Ouverte) le long d'un parcours, par petits rectangles.
import type { Position } from '../../types';
import { echantillonner, projeter } from '../geo';
import { lireJson } from '../http';

export const WFS = 'https://data.geopf.fr/wfs/ows';
const MAX_OBJETS = 5000;

export interface Entite {
  properties: Record<string, unknown>;
  geometry: { type: string; coordinates: unknown } | null;
}

export type Emprise = [ouest: number, sud: number, est: number, nord: number];

export const degresLon = (m: number, lat: number): number => m / (111_320 * Math.cos((lat * Math.PI) / 180));
export const degresLat = (m: number): number => m / 111_320;

/** Rectangles qui couvrent le tracé par tronçons d'environ 5 km, élargis de `marge` mètres. */
export function emprises(ligne: Position[], marge: number, longueurM = 5000): Emprise[] {
  const pas = 250;
  const points = echantillonner(ligne, pas);
  const taille = Math.round(longueurM / pas);
  const sortie: Emprise[] = [];
  for (let i = 0; i < Math.max(1, points.length - 1); i += taille) {
    const bout = points.slice(i, i + taille + 1);
    const lons = bout.map((p) => p[0]);
    const lats = bout.map((p) => p[1]);
    const dLat = degresLat(marge);
    const dLon = degresLon(marge, lats[0]!);
    sortie.push([Math.min(...lons) - dLon, Math.min(...lats) - dLat, Math.max(...lons) + dLon, Math.max(...lats) + dLat]);
  }
  return sortie;
}

/** Plus petit rectangle redemandé, en degrés (300 m environ). */
const COTE_MIN = 0.003;

export async function lireCouche(couche: string, e: Emprise, filtre = '', champs = ''): Promise<Entite[]> {
  const q = new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: `BDTOPO_V3:${couche}`,
    outputFormat: 'application/json', SRSNAME: 'CRS:84', count: String(MAX_OBJETS),
    CQL_FILTER: `BBOX(geometrie,${e.map((v) => v.toFixed(5)).join(',')},'CRS:84')${filtre && ` AND ${filtre}`}`,
    ...(champs ? { propertyName: champs } : {}),
  });
  const { features } = await lireJson<{ features: Entite[] }>(`${WFS}?${q}`, 'BD TOPO');
  if (!Array.isArray(features)) throw new Error('BD TOPO : réponse illisible');
  if (features.length < MAX_OBJETS) return features;
  // Réponse coupée au maximum : sans la suite, un sentier ou une source manquerait sans que rien ne le dise.
  const [o, s, est, n] = e;
  if (est - o < COTE_MIN) throw new Error('BD TOPO : réponse incomplète');
  const [x, y] = [(o + est) / 2, (s + n) / 2];
  const quarts = await parLots<Emprise, Entite[]>([[o, s, x, y], [x, s, est, y], [o, y, x, n], [x, y, est, n]], (q) => lireCouche(couche, q, filtre, champs), 2);
  // À cheval sur deux quarts, un objet est rendu deux fois.
  const vus = new Set<unknown>();
  return quarts.flat().filter(({ properties: { cleabs } }) => cleabs === undefined || (!vus.has(cleabs) && vus.add(cleabs)));
}

/** Exécute des tâches en limitant le nombre de requêtes simultanées. */
export async function parLots<T, R>(entrees: T[], faire: (t: T) => Promise<R>, parallele = 4): Promise<R[]> {
  const sortie: R[] = new Array(entrees.length);
  let suivant = 0;
  await Promise.all(Array.from({ length: Math.min(parallele, entrees.length) }, async () => {
    while (suivant < entrees.length) {
      const i = suivant++;
      sortie[i] = await faire(entrees[i]!);
    }
  }));
  return sortie;
}

/** Tous les sommets d'une géométrie GeoJSON, quel que soit son type. */
export function sommets(coordonnees: unknown): Position[] {
  if (!Array.isArray(coordonnees)) return [];
  if (typeof coordonnees[0] === 'number') return [[coordonnees[0], coordonnees[1] as number]];
  return coordonnees.flatMap(sommets);
}

/**
 * Projection sur le tracé, ou null au-delà de `marge` mètres. Un quadrillage écarte d'abord les points
 * lointains : il y a des milliers de sommets et la projection exacte est lente.
 */
export function creerProche(ligne: Position[], marge: number): (p: Position) => { d: number; ecart: number } | null {
  const lat = ligne[0]![1];
  const pasLat = degresLat(marge + 50);
  const pasLon = degresLon(marge + 50, lat);
  const cases = new Set<string>();
  const indice = ([x, y]: Position): [number, number] => [Math.floor(x / pasLon), Math.floor(y / pasLat)];
  for (const p of echantillonner(ligne, 50)) {
    const [i, j] = indice(p);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cases.add(`${i + a}/${j + b}`);
  }
  return (p) => {
    if (!cases.has(indice(p).join('/'))) return null;
    const r = projeter(ligne, p);
    return r.ecart <= marge ? r : null;
  };
}

export const jourDe = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined);
