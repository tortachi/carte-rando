// Proposition des nuits selon la durée de marche visée par jour.
import type { PointProfil, PoiSurTrace, Reglages } from '../types';
import { tempsRestant } from './temps';

/** Coût d'un découpage, comparé terme à terme : heures en trop, nombre de jours, inégalité des journées. */
type Cout = [number, number, number];

const meilleur = (a: Cout, b: Cout): boolean => {
  for (let i = 0; i < 3; i++) if (Math.abs(a[i]! - b[i]!) > 1e-9) return a[i]! < b[i]!;
  return false;
};

/** Refuges utilisables comme fin d'étape : ni au départ, ni à l'arrivée. */
export const candidats = (pois: PoiSurTrace[], total: number): PoiSurTrace[] =>
  pois.filter((p) => p.type === 'refuge' && p.d > 100 && p.d < total - 100).sort((a, b) => a.d - b.d);

/**
 * Choisit les nuits : le moins de dépassement possible, puis le moins de jours,
 * puis les journées les plus égales. `depasse` signale qu'une journée reste trop longue.
 */
export function proposerNuits(
  profil: PointProfil[],
  pois: PoiSurTrace[],
  total: number,
  reglages: Reglages,
): { nuits: string[]; depasse: boolean } {
  const refuges = candidats(pois, total);
  const bornes = [0, ...refuges.map((r) => r.d), total];
  const couts: Cout[] = [[0, 0, 0]];
  const depuis: number[] = [0];
  for (let j = 1; j < bornes.length; j++) {
    for (let i = 0; i < j; i++) {
      const h = tempsRestant(profil, bornes[i]!, bornes[j]!, reglages).heures;
      const c: Cout = [
        couts[i]![0] + Math.max(0, h - reglages.heuresParJour),
        couts[i]![1] + 1,
        couts[i]![2] + h * h,
      ];
      if (!couts[j] || meilleur(c, couts[j]!)) {
        couts[j] = c;
        depuis[j] = i;
      }
    }
  }
  const nuits: string[] = [];
  for (let j = depuis[bornes.length - 1]!; j > 0; j = depuis[j]!) nuits.unshift(refuges[j - 1]!.id);
  return { nuits, depasse: couts.at(-1)![0] > 1e-9 };
}
