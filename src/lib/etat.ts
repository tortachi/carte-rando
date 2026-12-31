// Phrase d'état du suivi, commune au bandeau et au mode poche : ne jamais rassurer à tort.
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

export function texteSuivi({ actif, hors, ecart, message, releve, cap }: EtatSuivi, maintenant = Date.now()): string {
  const age = releve ? maintenant - releve.recu : 0;
  // Avant tout le reste : sans position récente, on ne sait plus si l'on est sur le tracé.
  if (actif && age > POSITION_VIEILLE_MS) {
    return `${hors ? '⚠ Vous étiez hors du tracé. ' : ''}Dernière position reçue il y a ${Math.round(age / 60_000)} min`;
  }
  if (hors) return `⚠ Hors du tracé : ${Math.round(ecart ?? 0)} m${cap == null ? '' : `, ${versOu(cap)}`}`;
  if (message) return message;
  if (!actif) return 'GPS arrêté';
  if (!releve) return 'Recherche du GPS…';
  const precision = Math.round(releve.precision);
  // Même limite que le détecteur : au-delà, il ne peut pas voir une sortie de tracé.
  if (precision > 100) return `Position trop imprécise (${precision} m) : tracé non surveillé`;
  if (ecart !== null && ecart > Math.max(30, precision)) return `À ${Math.round(ecart)} m du tracé (précision ${precision} m)`;
  return `Sur le tracé (précision ${precision} m)`;
}
