// Argent liquide et dernières occasions : distributeurs et pharmacies le long du parcours, nuits à payer entre deux.
import type { Randonnee, Reglages, Service } from '../types';
import { longueur } from './geo';
import { nuitees } from './reservations';

export interface Trajet {
  /** Distributeur où retirer ; absent : avant de partir. */
  ou?: Service;
  de: number;
  a: number;
  /** Euros déjà connus, et nuits dont le prix ne l'est pas. */
  prix: number;
  sansPrix: string[];
}

/** Village : deux distributeurs voisins ne coupent pas le parcours en deux. */
const MEME_M = 1500;

/** Ce qu'il faut avoir en poche à chaque distributeur, jusqu'au suivant. Seules les nuits à payer comptent. */
export function especes(rando: Randonnee, reglages: Reglages): Trajet[] {
  if (!rando.services) return [];
  const total = longueur(rando.ligne);
  const lieux = rando.services.filter((s) => s.type === 'distributeur').filter((s, i, l) => !l[i + 1] || l[i + 1]!.d - s.d > MEME_M);
  const bornes: Trajet[] = [{ de: 0, a: total, prix: 0, sansPrix: [] }, ...lieux.map((ou): Trajet => ({ ou, de: ou.d, a: total, prix: 0, sansPrix: [] }))];
  bornes.forEach((b, i) => {
    b.a = bornes[i + 1]?.de ?? total;
  });
  for (const { poi, reservation: r } of nuitees(rando, reglages)) {
    if (r.etat === 'paye' || r.etat === 'inutile' || r.carte) continue;
    const b = bornes.findLast((x) => x.de <= poi.d)!;
    if (r.prix === undefined) b.sansPrix.push(poi.nom);
    else b.prix += r.prix;
  }
  return bornes.filter((b) => b.prix > 0 || b.sansPrix.length);
}

export interface Derniere {
  /** Absent : aucun sur le parcours. */
  lieu?: Service;
  /** Sans rien ensuite pendant cette distance. */
  puis: number;
}
/** Un long trajet sans service commence : c'est là que l'on en a besoin. */
const LONG_M = 15_000;

/** Le dernier avant le plus long trajet sans ; null si l'on n'en est jamais loin. */
export function derniereOccasion(services: Service[] | undefined, type: Service['type'], total: number): Derniere | null {
  if (!services) return null;
  const lieux = services.filter((s) => s.type === type);
  let pire: Derniere = { puis: lieux[0]?.d ?? total };
  lieux.forEach((lieu, i) => {
    const puis = (lieux[i + 1]?.d ?? total) - lieu.d;
    if (puis > pire.puis) pire = { lieu, puis };
  });
  return pire.puis >= LONG_M ? pire : null;
}
