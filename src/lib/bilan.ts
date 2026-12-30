// Bilan de toutes les randos : ce que les traces GPS du téléphone disent avoir marché, année par année.
import type { Journee } from './carnet';
import { ajouterJours } from './dates';

export interface Marchee {
  id: string;
  nom: string;
  jours: Journee[];
}

export interface Annee {
  annee: string;
  randos: number;
  jours: number;
  nuits: number;
  metres: number;
  plus: number;
  heures: number;
}

export interface Record {
  nom: string;
  jour: Journee;
}

export interface Bilan {
  /** La plus récente d'abord. */
  annees: Annee[];
  total: Annee;
  plusLongue: Record;
  /** Absente si aucun relief n'est connu. */
  plusHaute: Record | null;
}

/** Une journée de quelques pas est un essai du GPS, pas une rando. */
const MIN_M = 500;

function additionner(annee: string, marchees: Marchee[]): Annee {
  const jours = marchees.flatMap((m) => m.jours);
  const dates = new Set(jours.map((j) => j.date));
  const somme = (lire: (j: Journee) => number) => jours.reduce((s, j) => s + lire(j), 0);
  return {
    annee, randos: marchees.length, jours: dates.size,
    // Une nuit dehors : la même rando reprend le lendemain.
    nuits: marchees.reduce((s, m) => s + m.jours.filter((j) => m.jours.some((k) => k.date === ajouterJours(j.date, 1))).length, 0),
    metres: somme((j) => j.metres), plus: somme((j) => j.plus), heures: somme((j) => j.heures),
  };
}

export function faireBilan(toutes: Marchee[]): Bilan | null {
  const marchees = toutes.map((m) => ({ ...m, jours: m.jours.filter((j) => j.metres >= MIN_M) })).filter((m) => m.jours.length);
  if (!marchees.length) return null;
  const annees = [...new Set(marchees.flatMap((m) => m.jours.map((j) => j.date.slice(0, 4))))].sort().reverse();
  const tous = marchees.flatMap(({ nom, jours }) => jours.map((jour) => ({ nom, jour })));
  const record = (lire: (j: Journee) => number) => tous.reduce((a, b) => (lire(b.jour) > lire(a.jour) ? b : a));
  const haute = record((j) => j.plus);
  return {
    annees: annees.map((an) => additionner(an, marchees.map((m) => ({ ...m, jours: m.jours.filter((j) => j.date.startsWith(an)) })).filter((m) => m.jours.length))),
    total: additionner('Total', marchees),
    plusLongue: record((j) => j.metres),
    plusHaute: haute.jour.plus > 0 ? haute : null,
  };
}
