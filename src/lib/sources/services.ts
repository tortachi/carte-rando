// Distributeurs de billets et pharmacies d'OpenStreetMap (ODbL), lus dans la même demande que les commerces.
import type { Position, Service } from '../../types';
import { avecPassages, idLieu } from '../passages';
import { creerProche } from './bdtopo';
import { idOsm, lieuDe, type Element } from './overpass';

const MARGE = 1000;
const NOMS: Record<Service['type'], string> = { distributeur: 'Distributeur de billets', pharmacie: 'Pharmacie' };

export const criteresServices = (cadre: string): string[] => [`nwr[amenity~"^(atm|bank|post_office|pharmacy)$"](${cadre});`];

/** Une banque ou une poste ne compte que si sa fiche dit qu'elle a un distributeur. */
const typeDe = (t: Record<string, string>): Service['type'] | null =>
  t.amenity === 'pharmacy' ? 'pharmacie' : t.amenity === 'atm' || (/^(bank|post_office)$/.test(t.amenity ?? '') && t.atm === 'yes') ? 'distributeur' : null;

export function trierServices(elements: Element[], ligne: Position[]): Service[] {
  const proche = creerProche(ligne, MARGE);
  const gardes = elements.flatMap((e): Service[] => {
    const t = e.tags ?? {};
    const [type, position] = [typeDe(t), lieuDe(e)];
    if (!type || !position || /^(private|no|customers)$/.test(t.access ?? '') || /^(closed|off)$/i.test(t.opening_hours ?? '')) return [];
    const ici = proche(position);
    return ici ? [{ id: idOsm(e), type, nom: (t.name ?? t.operator)?.trim() || NOMS[type], position, ...ici, ...(t.opening_hours ? { horaires: t.opening_hours } : {}) }] : [];
  });
  return avecPassages(ligne, gardes).map((s) => ({ ...s, id: idLieu(s.id) })).sort((a, b) => a.d - b.d);
}
