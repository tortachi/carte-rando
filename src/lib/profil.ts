// Lecture du profil : pente en un point, et portions raides à colorer.
import type { PointProfil } from '../types';
import { altitudeA } from './temps';

/** Pente en %, positive en montée, mesurée sur `large` mètres autour de `d` ; null sans relief. */
export function penteA(profil: PointProfil[], d: number, large = 100): number | null {
  const total = profil.at(-1)?.d ?? 0;
  const [de, a] = [Math.max(0, d - large / 2), Math.min(total, d + large / 2)];
  const [bas, haut] = [altitudeA(profil, de), altitudeA(profil, a)];
  return bas === null || haut === null || a - de < 1 ? null : ((haut - bas) / (a - de)) * 100;
}

/** 1 : raide (15 %) ; 2 : très raide (25 %) ; 3 : au-delà de 35 %, on s'aide des mains ou l'on glisse. */
export type Raideur = 1 | 2 | 3;
export const SEUILS_RAIDEUR: [Raideur, number][] = [[3, 35], [2, 25], [1, 15]];
/** Assez long pour ignorer le bruit du relief ; plus long sur un grand parcours, où l'on ne verrait rien de plus fin. */
const pas = (total: number) => Math.max(100, total / 300);

export function portionsRaides(profil: PointProfil[]): { de: number; a: number; raideur: Raideur }[] {
  const total = profil.at(-1)?.d ?? 0;
  const portions: { de: number; a: number; raideur: Raideur }[] = [];
  for (let de = 0; de < total; de += pas(total)) {
    const a = Math.min(total, de + pas(total));
    const pente = Math.abs(penteA(profil, (de + a) / 2, a - de) ?? 0);
    const raideur = SEUILS_RAIDEUR.find(([, seuil]) => pente >= seuil)?.[0];
    if (!raideur) continue;
    const avant = portions.at(-1);
    if (avant?.raideur === raideur && avant.a === de) avant.a = a;
    else portions.push({ de, a, raideur });
  }
  return portions;
}
