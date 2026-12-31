// Dire l'état d'une rivière mesurée : monte, baisse, plus haute que d'habitude.
import type { Difficulte, Riviere, Rivieres } from '../types';

export type Tendance = 'monte' | 'baisse' | 'stable' | null;

/** Sur 24 heures. Hauteur en mm, débit en litres par seconde. */
export function tendance(r: Riviere): Tendance {
  if (r.hier === null) return null;
  if (r.grandeur === 'hauteur') return r.valeur - r.hier >= 100 ? 'monte' : r.hier - r.valeur >= 100 ? 'baisse' : 'stable';
  if (r.hier <= 0) return null;
  const part = r.valeur / r.hier;
  return part >= 1.25 ? 'monte' : part <= 0.8 ? 'baisse' : 'stable';
}

const haute = (r: Riviere): boolean => r.habituel !== null && (r.grandeur === 'debit' ? r.habituel > 0 && r.valeur >= 1.5 * r.habituel : r.valeur >= r.habituel + 200);
/** À dire avant un gué : l'eau monte, ou elle est déjà bien plus haute que d'habitude. */
export const aCraindre = (r: Riviere): boolean => tendance(r) === 'monte' || haute(r);

const virgule = (n: number, chiffres: number): string => n.toFixed(chiffres).replace('.', ',');
export const direValeur = ({ grandeur, valeur }: Riviere): string =>
  grandeur === 'hauteur' ? `${virgule(valeur / 1000, 2)} m à l’échelle` : `${virgule(valeur / 1000, valeur < 10_000 ? 1 : 0)} m³/s`;

export function direRiviere(r: Riviere): string {
  const t = tendance(r);
  const ecart = r.hier === null ? 0 : r.grandeur === 'hauteur' ? Math.round(Math.abs(r.valeur - r.hier) / 10) : Math.round(Math.abs(r.valeur / r.hier - 1) * 100);
  const combien = `${ecart} ${r.grandeur === 'hauteur' ? 'cm' : '%'} en 24 h`;
  return [
    direValeur(r),
    t === 'monte' ? `monte, + ${combien}` : t === 'baisse' ? `baisse, − ${combien}` : t === 'stable' ? 'stable depuis la veille' : 'tendance inconnue',
    haute(r) && 'nettement plus que d’habitude ce mois-ci',
  ].filter(Boolean).join(', ');
}

/** Le prochain gué, avec la station la plus proche de lui le long du parcours. */
export function gueDevant(rivieres: Rivieres | undefined, difficulte: Difficulte | undefined, d: number, portee: number): { de: number; station: Riviere } | null {
  const gue = difficulte?.passages.find((p) => p.type === 'gue' && p.a >= d && p.de - d <= portee);
  if (!gue || !rivieres?.stations.length) return null;
  return { de: gue.de, station: rivieres.stations.reduce((m, s) => (Math.abs(s.d - gue.de) + s.ecart < Math.abs(m.d - gue.de) + m.ecart ? s : m)) };
}
