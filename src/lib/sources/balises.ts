// Les itinéraires balisés d'OpenStreetMap (ODbL) autour du parcours. Leurs tracés, pas des images : Waymarked Trails n'est pas fait pour être téléchargé.
import type { Position } from '../../types';
import { assembler, type BalisesGardees } from '../balises';
import { emprises } from './bdtopo';
import { demander, type Element } from './overpass';

/** La bande que les cartes hors ligne montrent encore en détail. */
export const BALISES_M = 2000;
/** 20 km de parcours par demande : plus, un serveur chargé refuse ou coupe. */
const PAR_DEMANDE = 2;

/** Les itinéraires qui passent là, puis les seules voies qu'ils y suivent. */
export const demandeBalises = (cadres: string[]): string =>
  `(${cadres.map((c) => `rel[type=route][route~"^(hiking|foot)$"](${c});`).join('')})->.r;.r out body;(${cadres.map((c) => `way(r.r)(${c});`).join('')});out skel geom;`;

export async function balisesLeLong(ligne: Position[]): Promise<BalisesGardees> {
  const cadres = emprises(ligne, BALISES_M, 10_000).map(([o, s, e, n]) => [s, o, n, e].map((v) => v.toFixed(4)).join(','));
  const elements: Element[] = [];
  // L'une après l'autre : ces serveurs sont vite débordés.
  for (let i = 0; i < cadres.length; i += PAR_DEMANDE) for (const e of await demander(demandeBalises(cadres.slice(i, i + PAR_DEMANDE)))) elements.push(e);
  return assembler(elements);
}
