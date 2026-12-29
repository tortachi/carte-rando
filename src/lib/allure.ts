// Allure réelle : compare la marche du jour au temps que les réglages prévoyaient.
import type { PointProfil, Reglages } from '../types';
import type { PointJournal } from './db';
import { tempsRestant } from './temps';

/** Sans nouveau point pendant ce délai, on était en pause (ou sans GPS). */
const PAUSE_MS = 180_000;
const SAUT_M = 200;
/** En dessous, la mesure dit trop peu de choses. */
const MINIMUM_M = 1500;

export interface Allure {
  /** 1,2 : 20 % plus lent que prévu. */
  facteur: number;
  metres: number;
}

export function allureReelle(points: PointJournal[], profil: PointProfil[], reglages: Reglages): Allure | null {
  let reel = 0;
  let prevu = 0;
  let metres = 0;
  let debut: { d: number; date: number } | null = null;
  let avant: { d: number; date: number } | null = null;
  const clore = () => {
    if (debut && avant && avant.d > debut.d) {
      const t = tempsRestant(profil, debut.d, avant.d, reglages);
      reel += (avant.date - debut.date) / 3_600_000;
      prevu += t.heures;
      metres += t.metres;
    }
  };
  for (const { d, date } of points) {
    if (d === undefined) continue;
    if (!avant || date - avant.date > PAUSE_MS || Math.abs(d - avant.d) > SAUT_M) {
      clore();
      debut = { d, date };
    }
    avant = { d, date };
  }
  clore();
  if (metres < MINIMUM_M || prevu <= 0) return null;
  return { facteur: Math.min(3, Math.max(0.4, reel / prevu)), metres };
}

const borner = (v: number, pas: number, min: number, max: number) => Math.min(max, Math.max(min, Number((Math.round(v / pas) * pas).toFixed(1))));

/** Réglages corrigés, dans les limites et les pas du formulaire. */
export const adapterReglages = (r: Reglages, facteur: number): Reglages => ({
  ...r,
  vitesseKmh: borner(r.vitesseKmh / facteur, 0.1, 1, 8),
  monteeMh: borner(r.monteeMh / facteur, 10, 100, 1500),
});
