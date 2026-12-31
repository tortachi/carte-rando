// Lecture et écriture des GR en plusieurs fois : la liste gardée sur le téléphone, mise à jour avec les traces marchées.
import { dernierPoint, ecrireValeur, lireJournal, lireValeur, listerRandonnees } from './db';
import type { Position } from '../types';
import { relier } from './relier';
import { compter, lireMesGr, ouvrirSuivi, type GrSuivi } from './mesGr';

const CLE = 'mesGr';

export const listerGr = async (): Promise<GrSuivi[]> => lireMesGr(await lireValeur(CLE));

/** Remplace ou ajoute ; la liste entière est relue juste avant. */
export async function garderGr(s: GrSuivi): Promise<void> {
  await ecrireValeur(CLE, [...(await listerGr()).filter((x) => x.id !== s.id), s]);
}
export async function oublierGr(id: string): Promise<void> {
  await ecrireValeur(CLE, (await listerGr()).filter((x) => x.id !== id));
}

/** Compte les traces plus récentes que la dernière comptée. Une trace à la fois : toutes ensemble rempliraient la mémoire. */
export async function mettreAJour(suivis: GrSuivi[]): Promise<GrSuivi[]> {
  let faits = suivis;
  const depuis = new Map(suivis.map((s) => [s.id, s.vuLe]));
  const randos = (await Promise.all((await listerRandonnees()).map(async ({ id, ligne }) => ({ id, ligne, fin: (await dernierPoint(id))?.date ?? 0 }))))
    .filter((r) => r.fin > 0).sort((a, b) => a.fin - b.fin);
  for (const r of randos) {
    if (!suivis.some((s) => r.fin > depuis.get(s.id)!)) continue;
    const journal = relier(await lireJournal(r.id), r.ligne);
    faits = faits.map((s) => (r.fin > depuis.get(s.id)! ? compter(s, [journal]) : s));
  }
  return faits;
}

/** La liste, à jour ; réécrite seulement si une trace l'a changée. */
export async function listerAJour(): Promise<GrSuivi[]> {
  const avant = await listerGr();
  if (!avant.length) return avant;
  const apres = await mettreAJour(avant);
  if (apres.some((s, i) => s !== avant[i])) await ecrireValeur(CLE, apres);
  return apres;
}

/** Première portion d'un long itinéraire : il apparaît dans la liste, avant même d'être marché. */
export async function commencerGr(r: Pick<GrSuivi, 'id' | 'source' | 'nom'>, ligne: Position[], total: number): Promise<void> {
  if (!(await listerGr()).some((s) => s.id === r.id)) await garderGr(ouvrirSuivi(undefined, r, ligne, total));
}
