// Où tenter de capter : les endroits du parcours les plus dégagés autour de soi, d'après le relief gardé sur le téléphone.
import type { PointProfil, Position, Reglages } from '../types';
import { horizon } from './ensoleillement';
import { longueur, positionA } from './geo';
import type { Relief } from './relief';
import { tempsRetour } from './secours';
import { altitudeA, tempsRestant } from './temps';

export interface Degage {
  d: number;
  position: Position;
  alt: number | null;
  /** Part du ciel ouvert près de l'horizon, de 0 à 1. */
  ouvert: number;
  heures: number;
  sens: 'avant' | 'arriere' | 'ici';
}

const PORTEE_M = 3000;
const PAS_M = 200;
const DIRECTIONS = 16;
/** Au-dessus, une crête cache le relais. */
const BAS = 4;
/** Gain qui justifie de se déplacer. */
const MIEUX = 0.15;

/** Part des directions où rien ne cache l'horizon ; null sans relief. */
export function ouverture(relief: Relief, p: Position): number | null {
  let libres = 0;
  for (let k = 0; k < DIRECTIONS; k++) {
    const h = horizon(relief, p, (k * 360) / DIRECTIONS);
    if (h === null) return null;
    if (h < BAS) libres++;
  }
  return libres / DIRECTIONS;
}

/** Au plus deux endroits plus dégagés qu'ici, sur le parcours, le plus vite atteint d'abord. Rien hors sentier : ce serait un risque de plus. */
export function endroitsDegages(relief: Relief, ligne: Position[], profil: PointProfil[], d: number, r: Pick<Reglages, 'vitesseKmh' | 'monteeMh'>): { ici: number | null; mieux: Degage[] } {
  const ici = ouverture(relief, positionA(ligne, d));
  const total = longueur(ligne);
  const tous: Degage[] = [];
  for (let m = -PORTEE_M; m <= PORTEE_M; m += PAS_M) {
    const x = d + m;
    if (m === 0 || x < 0 || x > total) continue;
    const position = positionA(ligne, x);
    const ouvert = ouverture(relief, position);
    if (ouvert === null || ouvert < (ici ?? 0) + MIEUX) continue;
    tous.push({ d: x, position, alt: altitudeA(profil, x), ouvert, heures: (m > 0 ? tempsRestant(profil, d, x, r) : tempsRetour(profil, d, x, r)).heures, sens: m > 0 ? 'avant' : 'arriere' });
  }
  // Une heure de marche doit rapporter beaucoup de ciel.
  const note = (e: Degage) => e.ouvert - 0.4 * e.heures;
  const choisis: Degage[] = [];
  for (const e of tous.sort((a, b) => note(b) - note(a))) if (choisis.length < 2 && choisis.every((c) => Math.abs(c.d - e.d) > 600)) choisis.push(e);
  return { ici, mieux: choisis.sort((a, b) => a.heures - b.heures) };
}
