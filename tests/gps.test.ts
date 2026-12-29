import { describe, expect, it } from 'vitest';
import { creerDetecteur, distanceAuTrace } from '../src/lib/gps';
import type { Position } from '../src/types';

// Tracé d'est en ouest, puis vers le nord, près de Tignes.
const trace: Position[] = [[6.9, 45.45], [6.91, 45.45], [6.91, 45.46]];

describe('distance point-polyligne', () => {
  it('est nulle sur le tracé', () => {
    expect(distanceAuTrace([6.905, 45.45], trace)).toBeLessThan(1);
  });
  it('mesure un écart connu : 0,001° de latitude fait environ 111 m', () => {
    expect(distanceAuTrace([6.905, 45.451], trace)).toBeCloseTo(111, -1);
  });
  it('prend le segment le plus proche, pas seulement les sommets', () => {
    expect(distanceAuTrace([6.9105, 45.455], trace)).toBeCloseTo(39, -1);
  });
  it('au-delà d’une extrémité, mesure jusqu’à l’extrémité', () => {
    expect(distanceAuTrace([6.89, 45.45], trace)).toBeCloseTo(780, -2);
  });
});

describe('détection de sortie de tracé', () => {
  it('n’alerte qu’après trois relevés de suite, et une seule fois', () => {
    const voir = creerDetecteur(30);
    expect([50, 60, 70, 80].map((e) => voir(e, 8).alerte)).toEqual([false, false, true, false]);
  });
  it('ignore un saut isolé du GPS', () => {
    const voir = creerDetecteur(30);
    expect([10, 90, 12, 95, 90].map((e) => voir(e, 8).hors)).toEqual([false, false, false, false, false]);
  });
  it('relève le seuil quand le GPS est imprécis', () => {
    const voir = creerDetecteur(30);
    expect([45, 45, 45, 45].some((e) => voir(e, 60).hors)).toBe(false);
  });
  it('lève l’alerte au retour sur le tracé', () => {
    const voir = creerDetecteur(30);
    [50, 50, 50].forEach((e) => voir(e, 8));
    expect([10, 10].map((e) => voir(e, 8).hors)).toEqual([true, false]);
  });
});
