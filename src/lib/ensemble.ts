// Toutes les randos sur une carte : ce qui a été marché, sinon le parcours préparé, allégé pour l'affichage.
import type { Position, Randonnee, Trace } from '../types';
import { lireJournal } from './db';
import { distance, longueur } from './geo';
import { couperTrace } from './gpx';
import { assainir } from './partage';
import { relier } from './relier';

export interface Vue {
  id: string;
  nom: string;
  marchee: boolean;
  lignes: Position[][];
  /** Une boucle proposée : sa couleur, son résumé, et le tracé à ouvrir. */
  couleur?: string;
  detail?: string;
  trace?: Trace;
}

/** Quelques pas pour essayer le GPS ne font pas une rando marchée. */
const MIN_M = 500;

/** Points espacés d'au moins `pasM`, le dernier compris. */
export function alleger(ligne: Position[], pasM: number): Position[] {
  const garde: Position[] = [];
  ligne.forEach((p, i) => {
    if (!garde.length || i === ligne.length - 1 || distance(garde.at(-1)!, p) >= pasM) garde.push(p);
  });
  return garde;
}

export async function lireEnsemble(randos: Randonnee[]): Promise<Vue[]> {
  const vues: Vue[] = [];
  // Une trace à la fois : toutes ensemble, de longues randos rempliraient la mémoire.
  for (const r of randos) {
    const saine = assainir(r);
    if (!saine) continue; // tracé abîmé : elle ne s'ouvrirait pas non plus
    const { id, nom, ligne } = saine;
    const morceaux = couperTrace(relier(await lireJournal(id), ligne)).map((m) => alleger(m.map((p) => p.position), 50)).filter((m) => m.length > 1);
    const marchee = morceaux.reduce((s, m) => s + longueur(m), 0) >= MIN_M;
    vues.push({ id, nom, marchee, lignes: marchee ? morceaux : [alleger(ligne, 50)] });
  }
  return vues;
}
