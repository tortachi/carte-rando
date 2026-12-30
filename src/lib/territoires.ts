// Où l'IGN français a des cartes et des altitudes, et l'heure qu'il est sur place.
import type { Position } from '../types';

type Cadre = [ouest: number, sud: number, est: number, nord: number];

/** Rectangles larges : celui de la métropole déborde sur les pays voisins. */
const IGN: { cadre: Cadre; fuseau: string }[] = [
  { cadre: [-5.3, 41.2, 9.8, 51.2], fuseau: 'Europe/Paris' },
  { cadre: [55.1, -21.5, 55.95, -20.8], fuseau: 'Indian/Reunion' },
  { cadre: [44.9, -13.1, 45.4, -12.5], fuseau: 'Indian/Mayotte' },
  { cadre: [-63.3, 15.7, -60.9, 18.3], fuseau: 'America/Guadeloupe' },
  { cadre: [-61.4, 14.3, -60.7, 15], fuseau: 'America/Martinique' },
  { cadre: [-54.7, 2, -51.5, 6], fuseau: 'America/Cayenne' },
  { cadre: [-56.6, 46.6, -56, 47.2], fuseau: 'America/Miquelon' },
  { cadre: [163.4, -23, 168.3, -19.4], fuseau: 'Pacific/Noumea' },
  { cadre: [-154, -28, -134, -7], fuseau: 'Pacific/Tahiti' },
];
const ILES_BRITANNIQUES: Cadre = [-10.8, 49.8, 1.9, 61];

const dedans = ([lon, lat]: Position, [o, s, e, n]: Cadre): boolean => lon >= o && lon <= e && lat >= s && lat <= n;

/** Faux : l'IGN n'a rien ici, inutile de le lui demander. Vrai ne garantit rien : un voisin est dans le rectangle. */
export const ignPossible = (p: Position): boolean => IGN.some((t) => dedans(p, t.cadre));

/** Aucun point du parcours près de la France : carte et altitudes viennent d'ailleurs. */
export const loinDeFrance = (ligne: Position[]): boolean => !ligne.some(ignPossible);

/** Le 114 par SMS : métropole et départements d'outre-mer, pas les collectivités du Pacifique ni Saint-Pierre-et-Miquelon. */
export const sms114Possible = (p: Position): boolean =>
  IGN.some((t) => dedans(p, t.cadre) && !/Miquelon|Noumea|Tahiti/.test(t.fuseau));

/** Écosse, Angleterre, pays de Galles ; l'Irlande a ses propres services. */
export const enGrandeBretagne = (p: Position): boolean =>
  !ignPossible(p) && dedans(p, ILES_BRITANNIQUES) && !(p[0] < -5.4 && p[1] < 55.4);

/** Fuseau horaire de l'endroit ; indéfini si on ne le connaît pas : l'heure du téléphone sert alors. */
export const fuseauDe = (p: Position): string | undefined =>
  IGN.find((t) => dedans(p, t.cadre))?.fuseau ?? (dedans(p, ILES_BRITANNIQUES) ? 'Europe/London' : undefined);
