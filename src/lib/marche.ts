// Pendant la marche : temps sans bouger, rappels de boire et de manger, dernière heure pour faire demi-tour, batterie.
import type { PointJournal } from './db';
import { distance } from './geo';

import { tempsRetour } from './secours';
import { PART_PAUSES, soleil } from './temps';
import type { PointProfil, Position, Reglages } from '../types';

type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh'>;

/** En dessous, c'est le GPS qui tremble. */
export const SUR_PLACE_M = 40;

/** Depuis quand on est au même endroit (ms) : le premier point de la fin de trace resté près du dernier. */
export function surPlaceDepuis(points: Pick<PointJournal, 'date' | 'position'>[], ici?: { date: number; position: Position }): number | null {
  const dernier = ici ?? points.at(-1);
  if (!dernier) return null;
  let debut = dernier.date;
  for (let i = points.length - 1; i >= 0 && distance(points[i]!.position, dernier.position) <= SUR_PLACE_M; i--) debut = Math.min(debut, points[i]!.date);
  return debut;
}

export type Rappel = 'boire' | 'manger';
export const BOIRE_MS = 30 * 60_000;
export const MANGER_MS = 2 * 3_600_000;
/** Ce qu'il est temps de rappeler, d'après les derniers rappels. */
export const rappelsDus = (maintenant: number, dernier: Record<Rappel, number>): Rappel[] =>
  [...(maintenant - dernier.manger >= MANGER_MS ? (['manger'] as const) : []), ...(maintenant - dernier.boire >= BOIRE_MS ? (['boire'] as const) : [])];

/** Heure au-delà de laquelle revenir au départ par le même chemin se finirait de nuit, pauses comprises ; null sans coucher de soleil. */
export function heureDemiTour(profil: PointProfil[], d: number, depart: Position, allure: Allure, maintenant = new Date()): { limite: Date; heures: number } | null {
  const coucher = soleil(depart, maintenant)?.coucher;
  if (!coucher || d < 200) return null;
  const { heures } = tempsRetour(profil, d, 0, allure);
  return { limite: new Date(coucher.getTime() - heures * (1 + PART_PAUSES) * 3_600_000), heures };
}

export interface Charge { date: number; niveau: number }
/** Niveau de batterie prévu dans `heures`, d'après la baisse relevée ; null tant qu'elle ne dit rien. */
export function batterieDans(releves: Charge[], heures: number): number | null {
  const [a, b] = [releves[0], releves.at(-1)];
  if (!a || !b || b.date - a.date < 20 * 60_000 || b.niveau >= a.niveau) return null;
  const parHeure = (a.niveau - b.niveau) / ((b.date - a.date) / 3_600_000);
  return Math.max(0, b.niveau - parHeure * heures);
}

/** Allures types, pour régler les temps en un appui. */
export const ALLURES = [
  { id: 'tranquille', nom: 'Tranquille', vitesseKmh: 3, monteeMh: 400 },
  { id: 'sportif', nom: 'Bon marcheur', vitesseKmh: 4, monteeMh: 550 },
  { id: 'enfants', nom: 'Avec des enfants', vitesseKmh: 2, monteeMh: 250 },
  { id: 'raquettes', nom: 'En raquettes', vitesseKmh: 2.5, monteeMh: 300 },
  { id: 'trail', nom: 'Trail', vitesseKmh: 8, monteeMh: 900 },
] as const;
