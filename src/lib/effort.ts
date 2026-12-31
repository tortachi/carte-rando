// Une étape bien plus dure que tout ce que l'on a déjà marché, d'après les traces gardées sur le téléphone.
import type { Journee } from './carnet';
import type { Etape } from './etapes';

/** Kilomètres-effort : 100 m de montée valent un kilomètre à plat. */
export const effort = ({ metres, plus }: { metres: number; plus: number }): number => metres / 1000 + plus / 100;

/** Journées trop courtes pour juger : un essai du GPS, une fin d'après-midi. */
const MIN_M = 3000;
/** En dessous, on ne connaît pas assez la personne. */
const MIN_JOURS = 3;
const BIEN_PLUS = 1.25;

export type Passe = { jours: number; pire: Journee } | null;

export function resumerPasse(jours: Journee[]): Passe {
  const vraies = jours.filter((j) => j.metres >= MIN_M);
  return vraies.length < MIN_JOURS ? null : { jours: vraies.length, pire: vraies.reduce((m, j) => (effort(j) > effort(m) ? j : m)) };
}

export const etapesTropDures = (etapes: Etape[], passe: Passe): Etape[] =>
  passe ? etapes.filter((e) => !e.repos && effort(e.temps) > BIEN_PLUS * effort(passe.pire)) : [];
