// Phrase d'état de la position : ne jamais laisser croire qu'une vieille position est la bonne.
import type { Releve } from './gps';
import { versOu } from './pentes';

/** Ce qu'il faut savoir du suivi pour le décrire. */
export interface EtatSuivi {
  actif: boolean;
  hors: boolean;
  ecart: number | null;
  message: string;
  releve: Releve | null;
  /** Direction du tracé, en degrés depuis le nord. */
  cap?: number | null;
}

export const POSITION_VIEILLE_MS = 90_000;
/** Encore assez juste pour choisir un chemin ou regarder autour de soi, sans avoir beaucoup marché. */
export const POSITION_UTILE_MS = 5 * 60_000;

/** « 12 min », « 3 h », « 2 jours ». */
export function direAge(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 90) return `${minutes} min`;
  const heures = Math.round(minutes / 60);
  return heures < 36 ? `${heures} h` : `${Math.round(heures / 24)} jours`;
}

/** La position, si elle vient d'être prise ; null si l'on a pu marcher depuis. */
export const recente = (releve: Releve | null, maintenant = Date.now()): Releve | null =>
  releve && maintenant - releve.recu <= POSITION_UTILE_MS ? releve : null;

export function texteSuivi({ actif, hors, ecart, message, releve, cap }: EtatSuivi, maintenant = Date.now()): string {
  const age = releve ? maintenant - releve.recu : 0;
  // Avant tout le reste : sans position récente, on ne sait plus si l'on est sur le tracé.
  if (age > POSITION_VIEILLE_MS) {
    return `${hors ? '⚠ Vous étiez hors du tracé. ' : ''}Dernière position il y a ${direAge(age)}${message ? `. ${message}` : ''}`;
  }
  if (hors) return `⚠ Hors du tracé : ${Math.round(ecart ?? 0)} m${cap == null ? '' : `, ${versOu(cap)}`}`;
  if (message) return message;
  if (!releve) return actif ? 'Recherche du GPS…' : 'GPS éteint';
  const precision = Math.round(releve.precision);
  // Même limite que le détecteur : au-delà, il ne peut pas voir une sortie de tracé.
  if (precision > 100) return `Position trop imprécise (${precision} m) : allez à découvert`;
  if (ecart !== null && ecart > Math.max(30, precision)) return `À ${Math.round(ecart)} m du tracé (précision ${precision} m)`;
  return `Sur le tracé (précision ${precision} m)`;
}
