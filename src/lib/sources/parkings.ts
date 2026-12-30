// Parkings d'OpenStreetMap (ODbL) près des deux bouts du parcours : venir en voiture, et y revenir.
import type { Parking, Position } from '../../types';
import { distance, longueur } from '../geo';
import { idOsm, interrogerOverpass, lieuDe, type Element } from './overpass';

/** À vol d'oiseau : au-delà, la marche d'approche compte. */
const MARGE = 1500;
const MAX_PAR_BOUT = 4;
/** Deux objets si proches décrivent le même parking. */
const MEME_M = 40;

export const criteresParkings = (cadre: string): string[] => [`nwr[amenity=parking](${cadre});`];

export function trierParkings(elements: Element[], bout: Position): Parking[] {
  const tous = elements.flatMap((e): Parking[] => {
    const t = e.tags ?? {};
    const position = lieuDe(e);
    // Réservé aux clients ou aux riverains, sous un immeuble, ou simple place le long d'une rue.
    if (t.amenity !== 'parking' || !position || /^(private|no|customers|permit|residents|delivery|employees)$/.test(t.access ?? '') || /^(underground|multi-storey|street_side|lane)$/.test(t.parking ?? '')) return [];
    const vol = distance(position, bout);
    if (vol > MARGE) return [];
    const places = Number(t.capacity);
    return [{
      id: idOsm(e), nom: t.name?.trim() || 'Parking', position, vol: Math.round(vol),
      ...(Number.isInteger(places) && places > 0 ? { places } : {}),
      ...(t.fee && t.fee !== 'no' ? { payant: true } : t.fee === 'no' ? { payant: false } : {}),
      ...(t.maxstay && !/^(no|none|unlimited)$/.test(t.maxstay) ? { limite: t.maxstay.slice(0, 30) } : {}),
    }];
  }).sort((a, b) => a.vol - b.vol);
  const gardes: Parking[] = [];
  for (const p of tous) if (gardes.length < MAX_PAR_BOUT && gardes.every((g) => distance(g.position, p.position) > MEME_M)) gardes.push(p);
  return gardes;
}

export const estBoucle = (ligne: Position[]): boolean => distance(ligne[0]!, ligne.at(-1)!) < 1000;

/** L'arrivée d'une boucle est son départ : elle n'est pas relue. */
export async function parkingsAuxBouts(ligne: Position[]): Promise<{ depart: Parking[]; arrivee: Parking[] }> {
  const total = longueur(ligne);
  const lire = async (de: number, a: number, bout: Position) => trierParkings(await interrogerOverpass(ligne, MARGE, criteresParkings, { de, a }), bout);
  const depart = await lire(0, Math.min(200, total), ligne[0]!);
  return { depart, arrivee: estBoucle(ligne) ? [] : await lire(Math.max(0, total - 200), total, ligne.at(-1)!) };
}
