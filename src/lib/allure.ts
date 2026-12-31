// Allure réelle : compare la marche du jour au temps que les réglages prévoyaient.
import type { PointProfil, Reglages } from '../types';
import type { PointJournal } from './db';
import { formaterDistance, formaterDuree, tempsRestant } from './temps';

/** Sans nouveau point pendant ce délai, on était en pause (ou sans GPS). */
const PAUSE_MS = 180_000;
const SAUT_M = 200;
/** En dessous, la mesure dit trop peu de choses. */
const MINIMUM_M = 1500;

/** Heures réelles et prévues sur les mêmes portions, en avançant le long du tracé. */
export interface Marche {
  reel: number;
  prevu: number;
  metres: number;
  /** Heures passées à l'arrêt, sans changer d'endroit. */
  pauses: number;
}

export interface Allure {
  /** 1,2 : 20 % plus lent que prévu. */
  facteur: number;
  metres: number;
}

export function mesurerMarche(points: PointJournal[], profil: PointProfil[], reglages: Reglages): Marche {
  let reel = 0;
  let prevu = 0;
  let metres = 0;
  let pauses = 0;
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
      // Un grand saut n'est pas une pause : l'appli était fermée.
      if (avant && Math.abs(d - avant.d) <= SAUT_M) pauses += (date - avant.date) / 3_600_000;
      debut = { d, date };
    }
    avant = { d, date };
  }
  clore();
  return { reel, prevu, metres, pauses };
}

export function allureReelle(points: PointJournal[], profil: PointProfil[], reglages: Reglages): Allure | null {
  const { reel, prevu, metres } = mesurerMarche(points, profil, reglages);
  if (metres < MINIMUM_M || prevu <= 0) return null;
  return { facteur: Math.min(3, Math.max(0.4, reel / prevu)), metres };
}

/** Une journée marchée, face à ce que les réglages prévoient ; rien si l'on a trop peu suivi le tracé. */
export function comparerJour(points: PointJournal[], profil: PointProfil[], reglages: Reglages): (Marche & { facteur: number }) | null {
  const m = mesurerMarche(points, profil, reglages);
  return m.metres < MINIMUM_M || m.prevu <= 0 ? null : { ...m, facteur: m.reel / m.prevu };
}

/** « Prévu 5 h 10, marché 5 h 45 (11 % de plus), et 1 h 20 de pauses. » */
export function direEcart({ prevu, reel, pauses, facteur, metres }: Marche & { facteur: number }): string {
  const ecart = Math.round(Math.abs(facteur - 1) * 100);
  return `Sur ${formaterDistance(metres)} du tracé : prévu ${formaterDuree(prevu)}, marché ${formaterDuree(reel)} (${ecart < 3 ? 'comme prévu' : `${ecart} % de ${facteur > 1 ? 'plus' : 'moins'}`})${pauses >= 0.05 ? `, et ${formaterDuree(pauses)} de pauses` : ''}.`;
}

const borner = (v: number, pas: number, min: number, max: number) => Math.min(max, Math.max(min, Number((Math.round(v / pas) * pas).toFixed(1))));

/** Réglages corrigés, dans les limites et les pas du formulaire. */
export const adapterReglages = (r: Reglages, facteur: number): Reglages => ({
  ...r,
  vitesseKmh: borner(r.vitesseKmh / facteur, 0.1, 1, 8),
  monteeMh: borner(r.monteeMh / facteur, 10, 100, 1500),
});
