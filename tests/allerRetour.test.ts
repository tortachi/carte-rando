import { describe, expect, it } from 'vitest';
import { cumul, longueur, situer } from '../src/lib/geo';
import type { Position } from '../src/types';

const N = 100;
/** Aller-retour de 2 × 3,9 km ; le retour passe `decalage` degrés plus au nord (0,00003° ≈ 3 m). */
const parcours = (decalage: number): Position[] => {
  const aller = Array.from({ length: N + 1 }, (_, i): Position => [6.9 + i * 0.0005, 45.45]);
  return [...aller, ...aller.slice(0, -1).reverse().map(([x, y]): Position => [x, y + decalage])];
};
/** Écart le plus grand entre la position calculée et la vraie, avec un GPS qui bouge de quelques mètres. */
function erreurMax(ligne: Position[], indices: number[], attendu: (i: number, k: number) => number): number {
  const d = cumul(ligne);
  let avant: number | null = null;
  let pire = 0;
  indices.forEach((i, k) => {
    const [x, y] = ligne[i]!;
    avant = situer(ligne, d, [x + 0.00004 * Math.sin(k * 5), y + 0.00005 * Math.sin(k * 7)], avant).d;
    pire = Math.max(pire, Math.abs(avant - d[attendu(i, k)]!));
  });
  return pire;
}
const suite = (de: number, a: number) => Array.from({ length: Math.abs(a - de) + 1 }, (_, k) => de + k * Math.sign(a - de));
const identite = (i: number) => i;

describe.each([['superposé', 0], ['décalé de 3 m', 0.00003]])('aller-retour %s', (_, decalage) => {
  const ligne = parcours(decalage);
  it('passe au retour une fois au bout', () => {
    expect(erreurMax(ligne, suite(0, 2 * N), identite)).toBeLessThan(60);
  });
  it('recule sur l’aller si l’on fait demi-tour en chemin', () => {
    expect(erreurMax(ligne, [...suite(0, 80), ...suite(79, 0)], identite)).toBeLessThan(60);
  });
  it('retrouve le bon passage après une perte de signal, en avant comme en arrière', () => {
    const d = cumul(ligne);
    expect(situer(ligne, d, ligne[60]!, d[50]!).d).toBeCloseTo(d[60]!, -2);
    expect(situer(ligne, d, ligne[30]!, d[50]!).d).toBeCloseTo(d[30]!, -2);
    expect(situer(ligne, d, ligne[130]!, d[150]!).d).toBeCloseTo(d[130]!, -2);
  });
});

it('ne prend pas de retard dans des lacets serrés', () => {
  // Lacets de 200 m espacés de 25 m.
  const ligne: Position[] = [];
  for (let k = 0; k < 8; k++) for (let i = 0; i <= 10; i++) ligne.push([6.9 + (k % 2 ? 10 - i : i) * 0.000255, 45.45 + k * 0.000225]);
  expect(erreurMax(ligne, suite(0, ligne.length - 1), identite)).toBeLessThan(40);
});
it('mesure la longueur connue d’une ligne : 0,01° de latitude fait environ 1112 m', () => {
  const l: Position[] = [[6.9, 45.45], [6.9, 45.455], [6.9, 45.46]];
  expect(longueur(l)).toBeCloseTo(1112, 0);
  expect(cumul(l).map(Math.round)).toEqual([0, 556, 1112]);
  expect([longueur([]), longueur([l[0]!])]).toEqual([0, 0]);
});
