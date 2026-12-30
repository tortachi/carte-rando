// Quand prendre le train : l'heure à laquelle en descendre pour partir, et celle où l'on sera de retour à la gare.
import type { Position, Randonnee, Reglages, Transport } from '../types';
import { ajouterMinutes } from './dates';
import { etapesDe } from './etapes';
import { PART_PAUSES } from './temps';

/** Marche jusqu'au départ, relief inconnu : un quart d'heure de marge par heure, comme les pauses. */
const marche = (pied: number, r: Pick<Reglages, 'vitesseKmh'>): number => (pied / 1000 / r.vitesseKmh) * (1 + PART_PAUSES) * 60;

/** « 07:10 » : heure à laquelle quitter la gare pour être au départ à l'heure prévue ; null si c'est la veille. */
export function quitterGare(rando: Pick<Randonnee, 'heureDepart'>, pied: number, r: Reglages): string | null {
  const h = ajouterMinutes(rando.heureDepart ?? '08:00', -Math.ceil(marche(pied, r)));
  return h.jour === 0 ? h.heure : null;
}

/** Heure d'arrivée à la gare le dernier jour, en partant chaque matin à la même heure ; null si c'est après minuit. */
export function rejoindreGare(rando: Randonnee, pied: number, r: Reglages): { date: string; heure: string } | null {
  const fin = etapesDe(rando, r).at(-1)!;
  const h = ajouterMinutes(rando.heureDepart ?? '08:00', Math.ceil(fin.temps.heures * (1 + PART_PAUSES) * 60 + marche(pied, r)));
  return h.jour === 0 ? { date: fin.date, heure: h.heure } : null;
}

const lieu = ([lon, lat]: Position): string => `${lat.toFixed(5)},${lon.toFixed(5)}`;
/** Trajets en transports, horaires compris, sur le site de Google : seule la position de la gare y est envoyée, au toucher. */
export const lienTrajets = (t: Pick<Transport, 'position'>, sens: 'aller' | 'retour'): string =>
  `https://www.google.com/maps/dir/?api=1&${sens === 'aller' ? 'destination' : 'origin'}=${encodeURIComponent(lieu(t.position))}&travelmode=transit`;
