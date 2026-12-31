import { lineSliceAlong, lineString } from '@turf/turf';
import { expect, it } from 'vitest';
import { assembler, chainerDansLOrdre, cumul, distance, extraire, longueur, projeter, situer } from '../src/lib/geo';
import { ecrireGpx, lireGpx } from '../src/lib/gpx';
import type { Position } from '../src/types';

const a: Position = [6.9, 45.45];
const b: Position = [6.91, 45.45];
const c: Position = [6.92, 45.45];
const cul: Position = [6.91, 45.452];

it('raccorde des tronçons dans le désordre et écarte le cul-de-sac', () => {
  const [principal, reste] = assembler([[c, b], [b, cul], [a, b]]);
  expect(principal).toHaveLength(3);
  expect(longueur(principal!)).toBeCloseTo(longueur([a, b, c]), 0);
  expect(reste).toEqual(expect.arrayContaining([b, cul]));
});
it('ferme une boucle sans point de départ évident', () => {
  const [boucle] = assembler([[a, b], [b, cul], [cul, a]]);
  expect(boucle).toHaveLength(4);
});
it('n’invente pas de chemin entre deux tronçons éloignés', () => {
  expect(chainerDansLOrdre([[a, b], [[7.5, 45], [7.6, 45]]])).toHaveLength(2);
  expect(assembler([[a, b], [[7.5, 45], [7.6, 45]]])).toHaveLength(2);
});
it('extrait une portion à la bonne longueur', () => {
  expect(longueur(extraire([a, b, c], 100, 900))).toBeCloseTo(800, 0);
});
it('extrait la même portion que Turf, bouts compris', () => {
  const ligne: Position[] = Array.from({ length: 600 }, (_, i) => [6.8 + Math.sin(i / 20) * 0.01, 45.3 + i * 0.0002]);
  const total = longueur(ligne);
  for (const [de, a] of [[0, 400], [1234, 1250], [total / 3, total / 2], [total - 500, total], [0, total], [500, total + 1000]] as const) {
    const attendu = lineSliceAlong(lineString(ligne), de, a, { units: 'meters' }).geometry.coordinates as Position[];
    const obtenu = extraire(ligne, de, a);
    expect(Math.abs(longueur(obtenu) - longueur(attendu))).toBeLessThan(0.5);
    expect(distance(obtenu[0]!, attendu[0]!)).toBeLessThan(0.5);
    expect(distance(obtenu.at(-1)!, attendu.at(-1)!)).toBeLessThan(0.5);
  }
  expect(() => extraire(ligne, total + 1, total + 2)).toThrow();
});
it('sur un aller-retour, suit le bon passage', () => {
  const ligne = [a, b, c, b, a];
  const d = cumul(ligne);
  expect(situer(ligne, d, b, null).d).toBeCloseTo(d[1]!, 0);
  expect(situer(ligne, d, b, d[2]! + 200).d).toBeCloseTo(d[3]!, 0);
});
it('relit le GPX qu’elle écrit, nom compris', () => {
  const trace = lireGpx(ecrireGpx('Col <1> & lac', [[a, b, c]]), 'x');
  expect(trace.nom).toBe('Col <1> & lac');
  expect(trace.morceaux).toEqual([[a, b, c]]);
});
it('refuse un fichier sans tracé', () => {
  expect(() => lireGpx('<gpx></gpx>', 'x')).toThrow();
});
it('trouve le même point le plus proche sur un long tracé découpé en blocs', () => {
  const long = Array.from({ length: 1001 }, (_, i): Position => [6.9 + i * 0.0001, 45.45 + Math.sin(i / 50) * 0.002]);
  const r = projeter(long, long[777]!);
  expect(r.ecart).toBeLessThan(1);
  expect(r.d).toBeCloseTo(cumul(long)[777]!, 0);
});
