// Une rando marchée sans l'appli (montre, autre appli) : ses points datés deviennent la trace du carnet et des chiffres.
import type { Position, Randonnee } from '../types';
import type { PointJournal } from './db';
import { cumul, distance } from './geo';

/** Le même pas que le suivi de l'appli : une montre écrit chaque seconde, ce serait dix fois trop. */
const PAS_M = 10;

/** `de` et `a` : la portion gardée, en mètres sur `ligne`. Les points sans heure (raccords) sont laissés. */
export function versJournal(rando: string, ligne: Position[], heures: (number | null)[], de: number, a: number): PointJournal[] {
  const distances = cumul(ligne);
  const points: PointJournal[] = [];
  ligne.forEach((position, i) => {
    const [d, date] = [distances[i]!, heures[i] ?? null];
    if (date === null || d < de || d > a) return;
    const avant = points.at(-1);
    if (avant && i < ligne.length - 1 && distance(avant.position, position) < PAS_M) return;
    points.push({ rando, date, position, precision: 10, d: d - de });
  });
  return points;
}

export const FAITE = 'Faite';
/** Proposées d'office ; on peut en ajouter. */
export const ETIQUETTES = ['À faire', FAITE, 'Avec enfants'];
export const MAX_ETIQUETTE = 30;

/** Étiquettes en usage, celles de l'appli d'abord. */
export const etiquettesDe = (randos: Pick<Randonnee, 'etiquettes'>[]): string[] => {
  const usage = new Set(randos.flatMap((r) => r.etiquettes ?? []));
  return [...ETIQUETTES.filter((e) => usage.has(e)), ...[...usage].filter((e) => !ETIQUETTES.includes(e)).sort((a, b) => a.localeCompare(b, 'fr'))];
};
