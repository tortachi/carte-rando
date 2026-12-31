// Les cartes hors ligne d'une rando : lesquelles il faut, lesquelles sont vraiment sur le téléphone.
import type { Position, Randonnee, Tuile } from '../types';
import { associerTuiles, clesTuiles, enregistrerTuile, modifierRandonnee, tuilePresente } from './db';
import { noter, noterDans } from './erreurs';
import { auPlus } from './http';
import { garderReserve, type Reserve } from './reserve';
import { CALQUE_PENTES, CALQUE_RELIEF, FOND_HORS_LIGNE, fondPour } from './fonds';
import { cleTuile, creerPool, MAX_TUILES, telecharger, tuilesCouloir, ZOOMS, type Bilan } from './tiles';

export function tuilesPour(ligne: Position[]): { gabarit: string; tuiles: Tuile[] } {
  const fond = fondPour(FOND_HORS_LIGNE, ligne);
  return { gabarit: fond.url, tuiles: tuilesCouloir(ligne, ZOOMS.filter((z) => z <= fond.zoomMax)) };
}

export type SurcoucheId = 'relief' | 'reliefFin' | 'pentesIgn';
/** Calques à garder en plus de la carte, avec le poids moyen mesuré de leurs images. En dessous du niveau 11, on ne lit plus une pente. */
export const SURCOUCHES: Record<SurcoucheId, { nom: string; detail: string; url: string; zoomMin: number; zoomMax: number; octets: number }> = {
  relief: { nom: 'Relief LiDAR', detail: 'barres, ravins, vieux chemins', url: CALQUE_RELIEF.url, zoomMin: 11, zoomMax: CALQUE_RELIEF.zoomMax, octets: 72_000 },
  reliefFin: { nom: 'Relief LiDAR très fin', detail: 'en plus du précédent : net en zoomant, à moins de 200 m du tracé', url: CALQUE_RELIEF.url, zoomMin: CALQUE_RELIEF.zoomFin, zoomMax: CALQUE_RELIEF.zoomFin, octets: 70_000 },
  pentesIgn: { nom: 'Pentes IGN', detail: '30° et plus, en couleurs', zoomMin: 11, ...CALQUE_PENTES, octets: 50_000 },
};

export function tuilesSurcouche(id: SurcoucheId, ligne: Position[]): { gabarit: string; tuiles: Tuile[] } {
  const { url, zoomMin, zoomMax } = SURCOUCHES[id];
  return { gabarit: url, tuiles: tuilesCouloir(ligne, ZOOMS.filter((z) => z >= zoomMin && z <= zoomMax)) };
}

/** Les images de chaque calque sont rangées à part de celles de la carte : on retire l'un sans l'autre. */
export const cleLot = (rando: string, id: SurcoucheId): string => `${rando}:${id}`;

/** Le relief très fin est gardé tout le long : la carte peut le montrer sans réseau. */
export async function reliefFinGarde(ligne: Position[]): Promise<boolean> {
  const { gabarit, tuiles } = tuilesSurcouche('reliefFin', ligne);
  return tuiles.length > 0 && tuiles.length <= MAX_TUILES && (await compterManquantes(gabarit, tuiles)) === 0;
}

/** Télécharge un lot d'images et le range sous `lot` ; null si le téléphone n'a plus la moindre place. */
export async function telechargerLot(lot: string, gabarit: string, tuiles: Tuile[], signal: AbortSignal, progres: (n: number) => void): Promise<Bilan | null> {
  let reserve: Reserve | undefined;
  let pool: ReturnType<typeof creerPool> | undefined;
  try {
    // Firefox pose la question à l'utilisateur : le téléchargement n'attend pas sa réponse indéfiniment.
    await auPlus(10_000, navigator.storage?.persist?.().catch(() => false) ?? Promise.resolve(false), false);
    reserve = await garderReserve();
    pool = creerPool();
    signal.addEventListener('abort', pool.fermer);
    if (!reserve.tenue) return null;
    await associerTuiles(lot, tuiles.map((t) => cleTuile(gabarit, t)));
    return await telecharger(tuiles, {
      gabarit,
      obtenir: pool.obtenir,
      presente: tuilePresente,
      surPlein: reserve.rendre,
      enregistrer: (t, cle, blob) => enregistrerTuile(gabarit, t, cle, blob),
      progres: (n) => (n % 10 === 0 || n === tuiles.length) && progres(n),
      signal,
    });
  } finally {
    pool?.fermer();
    await reserve?.rendre().catch(noterDans('réserve de place'));
  }
}

/** Ce qu'il reste à dire après un téléchargement. */
export function direBilan(bilan: Bilan | null, total: number): string {
  if (!bilan) return 'Plus de place sur le téléphone. Libérez-en, puis relancez.';
  if (bilan.faites === total) return `✓ Cartes complètes : utilisables sans réseau.${bilan.absentes ? ` (${bilan.absentes} image(s) introuvable(s) chez le fournisseur.)` : ''}`;
  return `${bilan.plein ? 'Plus de place sur le téléphone. ' : ''}Incomplet : il manque ${total - bilan.faites} images sur ${total}. Relancez pour compléter.`;
}

export const direPoids = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1).replace('.', ',')} Go` : `${Math.ceil(n / 1e6)} Mo`);
/** Place laissée à la trace marchée et aux photos. */
const MARGE_OCTETS = 20e6;

/** Faux si la place manque et que l'on renonce ; sans réponse du téléphone, on essaie. */
export async function assezDePlace(gabarit: string, tuiles: Tuile[], octets: number): Promise<boolean> {
  try {
    const { usage = 0, quota } = (await navigator.storage?.estimate?.()) ?? {};
    const besoin = (await compterManquantes(gabarit, tuiles)) * octets;
    if (!quota || quota - usage > besoin + MARGE_OCTETS) return true;
    return confirm(`Il manque sans doute de la place : ${direPoids(besoin)} à télécharger, ${direPoids(Math.max(0, quota - usage))} libres. Télécharger quand même ?`);
  } catch (e) {
    noter('place libre', e);
    return true;
  }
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
