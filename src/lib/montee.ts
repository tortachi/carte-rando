// Les montées du parcours, et celle qui est en cours ou qui vient.
import type { PointProfil, Reglages } from '../types';
import { tempsRestant, type Restant } from './temps';

/** Une descente plus courte que cela ne coupe pas la montée en deux. */
const REPLAT_M = 30;
const MINIMUM_M = 80;

export interface Cote {
  de: number;
  a: number;
  bas: number;
  haut: number;
}

export function montees(profil: PointProfil[]): Cote[] {
  const p = profil.filter((x): x is { d: number; alt: number } => x.alt !== null);
  if (p.length < 2) return [];
  const cotes: Cote[] = [];
  let bas = p[0]!;
  let haut = p[0]!;
  const clore = () => {
    if (haut.d > bas.d && haut.alt - bas.alt >= MINIMUM_M) cotes.push({ de: bas.d, a: haut.d, bas: bas.alt, haut: haut.alt });
  };
  for (const x of p) {
    if (x.alt > haut.alt) haut = x;
    // Au pied d'une montée, ou redescendu nettement sous le sommet : tout recommence d'ici.
    if (x.alt <= bas.alt || haut.alt - x.alt >= REPLAT_M) {
      clore();
      bas = x;
      haut = x;
    }
  }
  clore();
  return cotes;
}

export interface MonteeSuivante extends Restant {
  numero: number;
  nombre: number;
  /** Mètres avant le pied ; 0 si la montée est en cours. */
  dans: number;
  sommet: number;
  /** Pente moyenne de ce qui reste, en %. */
  pente: number;
  /** Part déjà gravie, de 0 à 1. */
  faite: number;
}

export function monteeSuivante(cotes: Cote[], profil: PointProfil[], d: number, reglages: Pick<Reglages, 'vitesseKmh' | 'monteeMh'>): MonteeSuivante | null {
  const i = cotes.findIndex((c) => c.a > d + 20);
  if (i < 0) return null;
  const c = cotes[i]!;
  const t = tempsRestant(profil, Math.max(d, c.de), c.a, reglages);
  const total = c.haut - c.bas;
  return {
    ...t,
    numero: i + 1,
    nombre: cotes.length,
    dans: Math.max(0, c.de - d),
    sommet: c.haut,
    pente: Math.round((t.plus / t.metres) * 100),
    faite: d <= c.de ? 0 : Math.min(1, Math.max(0, 1 - t.plus / total)),
  };
}
