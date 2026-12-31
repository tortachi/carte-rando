// Randos finies dont les cartes prennent encore de la place.
import type { Randonnee, Reglages } from '../types';
import { ajouterJours } from './dates';
import { FAITE } from './dejaMarchee';
import { etapesDe } from './etapes';

/** On rentre parfois avec un jour ou deux de retard. */
const MARGE_JOURS = 3;

export const estFinie = (r: Randonnee, reglages: Reglages, jour: string): boolean =>
  r.etiquettes?.includes(FAITE) === true || (r.depart !== undefined && ajouterJours(etapesDe(r, reglages).at(-1)!.date, MARGE_JOURS) < jour);
