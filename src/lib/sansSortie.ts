// Parties du parcours d'où l'on met longtemps à rejoindre une route : là, un pépin ou un orage coûte cher.
import type { PointProfil, Reglages, Sortie } from '../types';
import { altitudeA, freinage } from './temps';

export interface SansSortie {
  de: number;
  a: number;
  /** Heures de marche jusqu'à la route la plus rapide à atteindre, au pire endroit. */
  pire: number;
}

const PAS_M = 250;
export const LONG_H = 2;
type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh'>;

/** `sorties` doit avoir été lu : une liste vide veut dire qu'aucun sentier connu ne mène à une route. */
export function sansSortie(sorties: Sortie[], profil: PointProfil[], total: number, r: Allure): SansSortie[] {
  const n = Math.max(1, Math.ceil(total / PAS_M));
  const d = Array.from({ length: n + 1 }, (_, i) => Math.min(total, i * PAS_M));
  const alt = d.map((x) => altitudeA(profil, x));
  const marche = (i: number, j: number): number => {
    const metres = Math.abs(d[j]! - d[i]!);
    const monte = alt[i] == null || alt[j] == null ? 0 : alt[j]! - alt[i]!;
    return metres / 1000 / r.vitesseKmh + Math.max(0, monte) / r.monteeMh + freinage(metres, Math.max(0, -monte), r);
  };
  // Les deux bouts du parcours comptent comme des sorties : on y est venu par une route.
  const heures = d.map((_, i) => (i === 0 || i === n ? 0 : Infinity));
  for (const s of sorties) {
    const i = Math.min(n, Math.round(s.d / PAS_M));
    heures[i] = Math.min(heures[i]!, s.metres / 1000 / r.vitesseKmh + s.plus / r.monteeMh + freinage(s.metres, s.moins, r));
  }
  // De proche en proche, dans un sens puis dans l'autre : avancer ou reculer jusqu'à la sortie.
  for (let i = n - 1; i >= 0; i--) heures[i] = Math.min(heures[i]!, marche(i, i + 1) + heures[i + 1]!);
  for (let i = 1; i <= n; i++) heures[i] = Math.min(heures[i]!, marche(i, i - 1) + heures[i - 1]!);
  const sortie: SansSortie[] = [];
  heures.forEach((h, i) => {
    if (h <= LONG_H) return;
    const avant = sortie.at(-1);
    if (avant && d[i]! - avant.a <= PAS_M + 1) {
      avant.a = d[i]!;
      avant.pire = Math.max(avant.pire, h);
    } else sortie.push({ de: d[i]!, a: d[i]!, pire: h });
  });
  return sortie.filter((x) => x.a > x.de);
}
