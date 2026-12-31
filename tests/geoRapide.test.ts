import { along, distance as distanceTurf, lineString, nearestPointOnLine, point } from '@turf/turf';
import { expect, it } from 'vitest';
import { distance, longueur, positionA, projeter } from '../src/lib/geo';
import type { Position } from '../src/types';

const M = { units: 'meters' } as const;
/** Sentier sinueux, avec des segments de 1 à 300 m et un point doublé. */
const ligne: Position[] = Array.from({ length: 300 }, (_, i): Position => [6 + i * 0.001 + Math.sin(i) * 0.002, 45 + Math.sin(i / 7) * 0.02]);
ligne.splice(100, 0, ligne[100]!);

it('donne les mêmes distances et les mêmes positions que Turf', () => {
  for (const [a, b] of [[[6, 45], [6.001, 45.001]], [[55.5, -21.1], [55.6, -21.2]], [[-6.2, 57.6], [-6.2, 57.6]], [[179.9, 0], [-179.9, 0]]] as [Position, Position][]) {
    expect(distance(a, b)).toBeCloseTo(distanceTurf(a, b, M), 6);
  }
  const total = longueur(ligne);
  for (let i = 0; i <= 50; i++) {
    const d = (total * i) / 50;
    expect(distance(positionA(ligne, d), along(lineString(ligne), d, M).geometry.coordinates as Position)).toBeLessThan(0.05);
  }
  expect([positionA(ligne, -5), positionA(ligne, total + 5)]).toEqual([ligne[0], ligne.at(-1)]);
});
it('refait la mesure quand la ligne s’allonge', () => {
  const l: Position[] = [[6, 45], [6.01, 45]];
  const avant = longueur(l);
  l.push([6.02, 45]);
  expect(longueur(l)).toBeCloseTo(avant * 2, 3);
  expect([longueur([]), longueur([[6, 45]])]).toEqual([0, 0]);
});

it('trouve le même point le plus proche que Turf, sur le tracé comme loin de lui', () => {
  const l = lineString(ligne);
  const auHasard = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  for (const large of [0.001, 0.02, 0.6]) {
    for (let i = 0; i < 60; i++) {
      const [x, y] = ligne[Math.floor(auHasard(i) * ligne.length)]!;
      const p: Position = [x + (auHasard(i + 0.3) - 0.5) * large, y + (auHasard(i + 0.6) - 0.5) * large];
      const turf = nearestPointOnLine(l, point(p), M).properties;
      const ici = projeter(ligne, p);
      expect(Math.abs(ici.ecart - turf.pointDistance)).toBeLessThan(0.05 + turf.pointDistance * 1e-4);
      // De loin, deux endroits du tracé peuvent être à la même distance : seul l'écart est alors comparé.
      if (turf.pointDistance < 500) expect(Math.abs(ici.d - turf.totalDistance)).toBeLessThan(1);
    }
  }
  expect(projeter(ligne, ligne[0]!)).toEqual({ ecart: 0, d: 0 });
  expect(projeter([[6, 45]], [6, 45]).ecart).toBe(Infinity);
});
