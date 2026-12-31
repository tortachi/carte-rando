// Pendant la marche : dernière heure pour faire demi-tour ; allures types.
import type { PointProfil, Position, Reglages } from '../types';
import { tempsRetour } from './secours';
import { PART_PAUSES, soleil } from './temps';

type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh'>;

/** Heure au-delà de laquelle revenir au départ par le même chemin se finirait de nuit, pauses comprises ; null sans coucher de soleil. */
export function heureDemiTour(profil: PointProfil[], d: number, depart: Position, allure: Allure, maintenant = new Date()): { limite: Date; heures: number } | null {
  const coucher = soleil(depart, maintenant)?.coucher;
  if (!coucher || d < 200) return null;
  const { heures } = tempsRetour(profil, d, 0, allure);
  return { limite: new Date(coucher.getTime() - heures * (1 + PART_PAUSES) * 3_600_000), heures };
}

/** Allures types, pour régler les temps en un appui. */
export const ALLURES = [
  { id: 'tranquille', nom: 'Tranquille', vitesseKmh: 3, monteeMh: 400 },
  { id: 'sportif', nom: 'Bon marcheur', vitesseKmh: 4, monteeMh: 550 },
  { id: 'enfants', nom: 'Avec des enfants', vitesseKmh: 2, monteeMh: 250 },
  { id: 'raquettes', nom: 'En raquettes', vitesseKmh: 2.5, monteeMh: 300 },
  { id: 'trail', nom: 'Trail', vitesseKmh: 8, monteeMh: 900 },
] as const;
