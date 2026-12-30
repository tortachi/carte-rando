// Les cartes hors ligne d'une rando : lesquelles il faut, lesquelles sont vraiment sur le téléphone.
import type { Position, Randonnee, Tuile } from '../types';
import { clesTuiles, modifierRandonnee } from './db';
import { FOND_HORS_LIGNE, fondPour } from './fonds';
import { cleTuile, tuilesCouloir, ZOOMS } from './tiles';

export function tuilesPour(ligne: Position[]): { gabarit: string; tuiles: Tuile[] } {
  const fond = fondPour(FOND_HORS_LIGNE, ligne);
  return { gabarit: fond.url, tuiles: tuilesCouloir(ligne, ZOOMS.filter((z) => z <= fond.zoomMax)) };
}

export async function compterManquantes(gabarit: string, tuiles: Tuile[]): Promise<number> {
  const presentes = await clesTuiles();
  return tuiles.filter((t) => !presentes.has(cleTuile(gabarit, t))).length;
}

/**
 * Le téléphone peut effacer des images, et une nouvelle version de l'appli changer de fond : « complètes »
 * est recontrôlé, sinon on partirait avec une carte trouée. Rend la rando corrigée, ou null si rien n'a changé.
 */
export async function verifierCartes(rando: Randonnee): Promise<Randonnee | null> {
  if (!rando.cartes) return null;
  const { gabarit, tuiles } = tuilesPour(rando.ligne);
  if (!(await compterManquantes(gabarit, tuiles))) return null;
  return (await modifierRandonnee(rando.id, () => ({ cartes: false }))) ?? null;
}
