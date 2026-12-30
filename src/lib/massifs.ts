// Idées de randos par massif : la recherche par nom de région donne souvent autre chose (« Jura » → Suisse).
// Identifiants d'OpenStreetMap contrôlés un par un ; le tracé, lui, est toujours relu en ligne.
import type { Resultat } from './sources/ign';

export interface Itineraire extends Resultat {
  /** Avant ce kilomètre, on n'est pas encore dans le massif : « Où partir ? » ne propose pas ce début. */
  depuisKm?: number;
}

export interface Massif {
  nom: string;
  /** Autres façons de le chercher, sans accents ni majuscules. */
  alias: string[];
  itineraires: Itineraire[];
}

const osm = (id: number, nom: string, detail: string): Resultat => ({ id: String(id), nom, source: 'waymarked', detail: `${detail} · OpenStreetMap`, grand: true, duree: 'longue' });

export const MASSIFS: Massif[] = [
  { nom: 'Écrins', alias: ['ecrin', 'oisans'], itineraires: [osm(2909096, 'GR 54 · Tour de l’Oisans et des Écrins', '192 km, boucle'), osm(11097196, 'GR 50 · Tour du Parc national des Écrins', '373 km, boucle')] },
  { nom: 'Belledonne', alias: ['belledone', 'beledonne'], itineraires: [osm(11999802, 'GR 738 · Haute Traversée de Belledonne', '131 km, du nord au sud')] },
  { nom: 'Vercors', alias: ['vercor'], itineraires: [osm(9920921, 'GR 91 · Traversée du Vercors nord-sud', '263 km, jusqu’au Ventoux'), osm(2535356, 'Grand Tour du Vercors à pied', '331 km, boucle'), osm(2785107, 'GR 93 · Traversée du Vercors', 'Valence → lac de Peyssier')] },
  { nom: 'Jura', alias: ['gtj', 'grande traversee du jura'], itineraires: [osm(1750445, 'GR 509 · Grande Traversée du Jura', '400 km, Mandeure → Culoz')] },
  { nom: 'Morvan', alias: ['morvans'], itineraires: [osm(12662183, 'Tour du Morvan', '232 km, boucle'), { ...osm(12798892, 'GR 13 · Du Gâtinais au Morvan', '461 km'), depuisKm: 245 }] },
  { nom: 'La Réunion', alias: ['reunion', 'ile de la reunion', 'mafate', 'cilaos', 'salazie'], itineraires: [osm(7238091, 'GR R1 · Tour du Piton des Neiges', '58 km, boucle'), osm(7238256, 'GR R2 · Traversée de l’île', '144 km, du nord au sud'), osm(7238289, 'GR R3 · Tour de Mafate', '41 km, boucle')] },
  { nom: 'Belle-Île-en-Mer', alias: ['belle ile', 'belleile'], itineraires: [osm(6850120, 'GR 340 · Tour de Belle-Île', '76 km, boucle')] },
  { nom: 'Île de Skye', alias: ['skye', 'isle of skye'], itineraires: [osm(14421894, 'Skye Trail', '129 km, Écosse')] },
];

const simple = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Le massif cherché, si la saisie n'est rien d'autre que son nom. */
export function massifDe(saisie: string): Massif | undefined {
  const t = simple(saisie).replace(/^(massif|parc|tour|traversee) (de la|de l|du|des|de|d) /, '').replace(/^(les|le|la|l) /, '');
  return MASSIFS.find((m) => simple(m.nom).replace(/^la /, '') === t || m.alias.includes(t));
}
