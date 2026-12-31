// Combien d'eau porter : d'après les heures de marche jusqu'au prochain point connu, pas les kilomètres.
import type { Commerce, Meteo, PointProfil, Parties, Reglages } from '../types';
import { estGarde } from './etapes';
import { pointsEau } from './lieux';
import { tempsRestant } from './temps';

const LITRES_PAR_HEURE = 0.5;
/** À partir de cette température annoncée, le double. */
const CHAUD_C = 25;
/** Au-delà, trop lourd ou trop long pour partir avec tout. */
export const MAX_LITRES = 4;

/** Partout sur le parcours : la prévision d'une étape est celle de son point haut, le plus frais. */
export const faitChaud = (meteo: Meteo | undefined, dates: string[]): boolean =>
  (meteo?.points ?? []).some((p) => p.jours.some((j) => dates.includes(j.date) && (j.tmax ?? 0) >= CHAUD_C));

/** Au demi-litre supérieur ; jamais moins d'un litre. */
export const litres = (heures: number, chaud = false): number => Math.max(1, Math.ceil(heures * LITRES_PAR_HEURE * (chaud ? 2 : 1) * 2 - 0.1) / 2);

export const ecrireLitres = (l: number): string => `${String(l).replace('.', ',')} litre${l >= 2 ? 's' : ''}`;

/** À partir de cette durée sans eau connue, la dernière source se signale à l'avance. */
export const LONG_SEC_H = 2.5;

export interface Sec {
  de: number;
  a: number;
  heures: number;
  /** Un magasin, un café ou un restaurant en chemin : on peut y demander de l'eau. */
  village: boolean;
}

export function tronconSec(profil: PointProfil[], commerces: Commerce[] | undefined, de: number, a: number, reglages: Pick<Reglages, 'vitesseKmh' | 'monteeMh'>): Sec {
  return { de, a, heures: tempsRestant(profil, de, a, reglages).heures, village: (commerces ?? []).some((c) => c.d > de && c.d < a) };
}

/** Le plus long moment sans eau connue ni refuge gardé, entre deux ravitaillements ou les extrémités. */
export function plusLongSansEau(rando: Parties<'pois' | 'lieux' | 'commerces' | 'profil'>, total: number, reglages: Pick<Reglages, 'vitesseKmh' | 'monteeMh'>): Sec {
  const points = [0, ...pointsEau(rando.pois, rando.lieux).map((e) => e.d), ...rando.pois.filter((p) => estGarde(p) && p.ecart <= 300).map((p) => p.d), total].sort((a, b) => a - b);
  return points.slice(1)
    .map((a, i) => tronconSec(rando.profil, rando.commerces, points[i]!, a, reglages))
    .reduce((m, s) => (s.heures > m.heures ? s : m));
}
