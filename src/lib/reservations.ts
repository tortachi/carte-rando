// Réservations des nuits : ce qui est fait, ce qui reste à appeler, et ce qui ne colle plus avec le plan.
import type { PoiSurTrace, Randonnee, Reglages, Reservation } from '../types';
import { formaterJour } from './dates';
import { estBivouac, estCamping, estGarde, etapesDe } from './etapes';

export const ETATS_RESERVATION: Record<Reservation['etat'], string> = { appeler: 'À appeler', attente: 'Réponse attendue', reserve: 'Réservé', paye: 'Réservé et payé', inutile: 'Pas de réservation' };

export interface Nuitee {
  poi: PoiSurTrace;
  /** Première nuit prévue ici (AAAA-MM-JJ) ; absente sans jour de départ. */
  date?: string;
  nuits: number;
  reservation: Reservation;
  /** Réservé pour un autre jour, ou un autre nombre de nuits, que le plan actuel. */
  decalage?: string;
}

export const faite = (r: Pick<Reservation, 'etat'>): boolean => r.etat === 'reserve' || r.etat === 'paye';

/** Une ligne par lieu où l'on dort, bivouacs exceptés, dans l'ordre de marche. */
export function nuitees(rando: Randonnee, reglages: Reglages): Nuitee[] {
  const etapes = etapesDe(rando, reglages);
  return rando.pois.filter((p) => rando.nuits.includes(p.id) && !estBivouac(p)).map((poi) => {
    const gardee = rando.reservations?.find((r) => r.nuit === poi.id);
    // Une cabane libre ne se réserve pas : elle n'est pas comptée tant qu'on ne dit rien.
    const reservation: Reservation = gardee ?? { nuit: poi.id, etat: estGarde(poi) || estCamping(poi) ? 'appeler' : 'inutile' };
    const nuits = rando.nuits.filter((n) => n === poi.id).length;
    const date = rando.depart ? etapes.find((e) => e.id === poi.id)?.date : undefined;
    const autreJour = faite(reservation) && reservation.date !== undefined && date !== undefined && reservation.date !== date;
    const autreDuree = faite(reservation) && reservation.nuits !== undefined && reservation.nuits !== nuits;
    return {
      poi, nuits, reservation, ...(date ? { date } : {}),
      ...(autreJour || autreDuree
        ? { decalage: `Réservé${reservation.date ? ` pour le ${formaterJour(reservation.date)}` : ''}${autreDuree ? `, ${reservation.nuits} nuit${reservation.nuits! > 1 ? 's' : ''}` : ''} ; votre plan dit ${date ? `le ${formaterJour(date)}` : 'autre chose'}${autreDuree ? `, ${nuits} nuit${nuits > 1 ? 's' : ''}` : ''}.` }
        : {}),
    };
  });
}

/** Le jour et la durée réservés sont retenus : c'est à eux que le plan est comparé. `recaler` : le refuge a accepté le nouveau plan. */
export function noterReservation(rando: Randonnee, n: Nuitee, change: Partial<Pick<Reservation, 'etat' | 'prix' | 'carte' | 'note'>>, recaler = false): Reservation[] {
  const { date: jour, nuits, ...reste } = { ...n.reservation, ...change };
  const garder = faite(n.reservation) && !recaler;
  const lu = faite(reste) ? { date: garder ? jour : n.date, nuits: garder ? nuits : n.nuits } : {};
  const neuve = Object.fromEntries(Object.entries({ ...reste, ...lu }).filter(([, v]) => v !== undefined && v !== '' && v !== false)) as unknown as Reservation;
  return [...(rando.reservations ?? []).filter((r) => r.nuit !== n.poi.id), neuve];
}

export function resumer(liste: Nuitee[]): { faites: number; total: number; prix: number; resteAPayer: number; aFaire: Nuitee[]; decalees: Nuitee[] } {
  const comptees = liste.filter((n) => n.reservation.etat !== 'inutile');
  const prix = (l: Nuitee[]) => l.reduce((s, n) => s + (n.reservation.prix ?? 0), 0);
  return {
    faites: comptees.filter((n) => faite(n.reservation)).length, total: comptees.length,
    prix: prix(liste), resteAPayer: prix(liste.filter((n) => n.reservation.etat !== 'paye')),
    aFaire: comptees.filter((n) => !faite(n.reservation)), decalees: liste.filter((n) => n.decalage),
  };
}
export const euros = (n: number): string => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`;
