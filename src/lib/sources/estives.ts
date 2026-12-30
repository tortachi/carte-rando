// Alpages, landes et parcours déclarés par les éleveurs (registre parcellaire de l'IGN, Licence Ouverte) : là où l'on croise troupeaux et chiens.
import type { Position } from '../../types';
import { cumul, echantillonner } from '../geo';
import { lireJson } from '../http';
import { emprises, parLots, WFS, type Emprise, type Entite } from './bdtopo';
import { dedans, polygones } from './zones';

const PAS_M = 50;
/** Entre deux parcelles voisines, on reste chez les brebis. */
const RACCORD_M = 500;
/** Un pré plus petit n'a guère de chien pour le garder. */
const HECTARES_MIN = 10;
const MAX = 1000;

export type Passage = { de: number; a: number };

async function lire(e: Emprise): Promise<Entite[]> {
  const q = new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'RPG.LATEST:parcelles_graphiques', outputFormat: 'application/json', SRSNAME: 'CRS:84',
    // Groupe 17 : « estives et landes ».
    count: String(MAX), CQL_FILTER: `BBOX(geom,${e.map((v) => v.toFixed(5)).join(',')},'CRS:84') AND code_group='17' AND surf_parc>=${HECTARES_MIN}`,
  });
  const { features } = await lireJson<{ features: Entite[] }>(`${WFS}?${q}`, 'Alpages');
  if (!Array.isArray(features) || features.length >= MAX) throw new Error('Alpages : réponse incomplète');
  return features;
}

export function passagesDans(points: Position[], d: number[], parcelles: Position[][][]): Passage[] {
  const cadres = parcelles.map((f) => {
    const [xs, ys] = [f[0]!.map((p) => p[0]), f[0]!.map((p) => p[1])];
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
  });
  const passages: Passage[] = [];
  points.forEach((p, i) => {
    if (!parcelles.some((f, k) => p[0] >= cadres[k]![0] && p[1] >= cadres[k]![1] && p[0] <= cadres[k]![2] && p[1] <= cadres[k]![3] && dedans(p, f))) return;
    const dernier = passages.at(-1);
    if (dernier && d[i]! - dernier.a <= RACCORD_M) dernier.a = d[i]!;
    else passages.push({ de: d[i]!, a: d[i]! });
  });
  // Un seul point touché : le chemin frôle la parcelle.
  return passages.filter((x) => x.a - x.de >= 2 * PAS_M);
}

export async function estivesLeLong(ligne: Position[]): Promise<Passage[]> {
  const points = echantillonner(ligne, PAS_M);
  const brut = cumul(points);
  const facteur = (cumul(ligne).at(-1) ?? 0) / (brut.at(-1) || 1);
  const parcelles = new Map<unknown, Position[][][]>();
  await parLots(emprises(ligne, 30, 10_000), async (e) => {
    for (const f of await lire(e)) parcelles.set(`${String(f.properties.num_ilot)}/${String(f.properties.num_parcel)}`, polygones(f.geometry));
  });
  return passagesDans(points, brut.map((x) => x * facteur), [...parcelles.values()].flat());
}
