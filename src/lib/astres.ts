// Lune et belles lumières : phase de la lune, heures dorées, et heure de départ conseillée quand il fait chaud.
import type { Position } from '../types';
import { positionSoleil } from './ensoleillement';
import { soleil } from './temps';

const MOIS_LUNAIRE_J = 29.530588853;
/** Une nouvelle lune connue : le 6 janvier 2000 à 18 h 14 TU. */
const NOUVELLE_LUNE = Date.UTC(2000, 0, 6, 18, 14);

export interface Lune {
  nom: string;
  /** Part éclairée, de 0 à 1. */
  eclairee: number;
}
/** À une demi-journée près : assez pour savoir si l'on y verra la nuit. */
export function lune(date: Date): Lune {
  const age = ((((date.getTime() - NOUVELLE_LUNE) / 86_400_000) % MOIS_LUNAIRE_J) + MOIS_LUNAIRE_J) % MOIS_LUNAIRE_J;
  const noms = ['nouvelle lune', 'premier croissant', 'premier quartier', 'lune gibbeuse croissante', 'pleine lune', 'lune gibbeuse décroissante', 'dernier quartier', 'dernier croissant'];
  return { nom: noms[Math.round((age / MOIS_LUNAIRE_J) * 8) % 8]!, eclairee: (1 - Math.cos((2 * Math.PI * age) / MOIS_LUNAIRE_J)) / 2 };
}

/** Le soleil est encore à moins de 6° : lumière basse et chaude. */
const DORE_DEG = 6;
/** Fin de la lumière dorée du matin et début de celle du soir, sur un horizon plat. */
export function heuresDorees(p: Position, midi: Date): { lever: Date; coucher: Date; matin: Date; soir: Date } | null {
  const s = soleil(p, midi);
  if (!s) return null;
  const PAS = 60_000;
  const chercher = (de: Date, sens: 1 | -1) => {
    for (let t = de.getTime(), i = 0; i < 12 * 60; i++, t += sens * PAS) if (positionSoleil(p, new Date(t)).hauteur >= DORE_DEG) return new Date(t);
    return null; // l'hiver, très au nord : doré toute la journée
  };
  const [matin, soir] = [chercher(s.lever, 1), chercher(s.coucher, -1)];
  return { ...s, matin: matin ?? s.coucher, soir: soir ?? s.lever };
}

export const CHAUD = 27;
/** Heure de départ (HH) pour marcher surtout avant la chaleur ; null si elle ne gêne pas. */
export function departAuFrais(tmax: number | null, heures: number, depart: number, lever: number): number | null {
  if (tmax === null || tmax < CHAUD) return null;
  // Arriver vers 13 h, pauses comprises, sans partir plus d'une demi-heure avant le jour.
  const conseil = Math.max(Math.ceil((lever - 0.5) * 2) / 2, Math.floor((13 - heures * 1.25) * 2) / 2);
  return conseil <= depart - 0.5 ? conseil : null;
}
