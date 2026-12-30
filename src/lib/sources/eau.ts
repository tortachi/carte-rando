// Eau potable d'OpenStreetMap en France : l'IGN ne dit jamais si l'eau d'un point se boit.
import type { Lieu, Position } from '../../types';
import { avecPassages } from '../passages';
import { creerProche } from './bdtopo';
import { ficheLe, idOsm, lieuDe, type Element } from './overpass';

/** Comme les points d'eau de l'IGN. */
const MARGE = 300;

export const criteresEau = (cadre: string): string[] => [`nwr[amenity=drinking_water](${cadre});`, `nwr[drinking_water~"^(yes|no|untreated)$"](${cadre});`];

export function versEau(e: Element, proche: ReturnType<typeof creerProche>): Lieu | null {
  const t = e.tags ?? {};
  const position = lieuDe(e);
  // « drinking_water » qualifie aussi un refuge ou un camping : ce n'est pas un robinet ouvert à tous.
  const point = t.amenity === 'drinking_water' || t.amenity === 'fountain' || t.amenity === 'water_point' || t.natural === 'spring' || t.man_made === 'water_tap' || t.man_made === 'water_well'
    // Le lavabo de toilettes publiques ; des toilettes sans eau potable n'apprennent rien.
    || (t.amenity === 'toilets' && t.drinking_water === 'yes');
  if (!point || !position || /^(private|no|customers)$/.test(t.access ?? '') || /^(closed|off)$/i.test(t.opening_hours ?? '')) return null;
  const ici = proche(position);
  if (!ici || ici.ecart > MARGE) return null;
  const mauvaise = t.drinking_water === 'no';
  // Aussi « untreated », « conditional » : ni bonne ni mauvaise, ne rien promettre.
  const bonne = t.drinking_water === 'yes' || t.drinking_water === undefined;
  const majLe = ficheLe(e);
  const nature = mauvaise ? 'eau non potable' : bonne ? `eau potable${t.amenity === 'toilets' ? ' des toilettes' : ''}` : 'eau à traiter';
  return {
    id: idOsm(e), nom: t.name?.trim() || nature[0]!.toUpperCase() + nature.slice(1), categorie: 'eau', nature, position, ...ici,
    ...(mauvaise || bonne ? { potable: bonne } : {}), ...(majLe ? { majLe } : {}),
  };
}

export function trierEau(elements: Element[], ligne: Position[]): Lieu[] {
  const proche = creerProche(ligne, MARGE);
  const gardes = new Map<string, Lieu>();
  for (const e of elements) {
    const l = versEau(e, proche);
    if (l) gardes.set(l.id, l);
  }
  return avecPassages(ligne, [...gardes.values()]);
}
