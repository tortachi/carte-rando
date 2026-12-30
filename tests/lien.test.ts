// Partage par lien : fidèle au tracé, assez court pour une messagerie, et méfiant à la lecture.
import { expect, it } from 'vitest';
import { distance, longueur, projeter } from '../src/lib/geo';
import { contientLien, ecrireLien, lireLien, simplifier } from '../src/lib/lien';
import type { Position } from '../src/types';

const ADRESSE = 'https://exemple.fr/carte-rando/';
/** Un sentier sinueux, un point tous les dix mètres environ. */
const sentier = (km: number): Position[] =>
  Array.from({ length: km * 100 }, (_, i): Position => [6.8 + i * 0.0001 + Math.sin(i / 9) * 0.0004, 45.4 + Math.sin(i / 40) * 0.004 + Math.cos(i / 7) * 0.0003]);
const rando = (km: number) => ({ nom: 'Tour du lac (20 km)', ligne: sentier(km), depart: '2027-07-10', gr: '55' });

it('rend le tracé à quinze mètres près, avec son nom, sa date et son GR', () => {
  const r = rando(20);
  const lien = ecrireLien(r, ADRESSE)!;
  expect(lien.length).toBeLessThanOrEqual(6000);
  const t = lireLien(`Voici : ${lien}\nà samedi !`);
  expect(t).toMatchObject({ nom: 'Tour du lac', depart: '2027-07-10', ref: 'GR 55', source: 'gpx' });
  const ligne = t.morceaux[0]!;
  expect(Math.max(...r.ligne.map((p) => projeter(ligne, p).ecart))).toBeLessThan(17);
  expect(distance(ligne[0]!, r.ligne[0]!)).toBeLessThan(2);
  expect(distance(ligne.at(-1)!, r.ligne.at(-1)!)).toBeLessThan(2);
  expect(Math.abs(longueur(ligne) / longueur(r.ligne) - 1)).toBeLessThan(0.1);
});

it('passe l’équateur, le méridien et les coordonnées négatives', () => {
  const ligne: Position[] = [[-0.01, -0.01], [0, 0.02], [0.03, -0.02], [-1.2, 0.5]];
  const lu = lireLien(ecrireLien({ nom: 'A', ligne }, ADRESSE)!).morceaux[0]!;
  lu.forEach((p, i) => p.forEach((v, axe) => expect(v).toBeCloseTo(ligne[i]![axe]!, 5)));
});

it('garde une boucle : le départ et l’arrivée au même endroit', () => {
  const boucle: Position[] = [[6, 45], [6.01, 45], [6.01, 45.01], [6, 45]];
  expect(simplifier(boucle, 10)).toEqual(boucle);
});

it('renvoie vers le fichier quand le parcours est trop long', () => {
  expect(ecrireLien(rando(400), ADRESSE)).toBeNull();
});

it('refuse un lien coupé, où que ce soit', () => {
  const lien = ecrireLien(rando(2), ADRESSE)!;
  for (let n = 1; n < lien.length - lien.indexOf('#'); n++) expect(() => lireLien(lien.slice(0, -n))).toThrow();
});

it('refuse un contenu piégé', () => {
  for (const t of ['', '!!', '_'.repeat(5000), 'gg', 'ggAA']) expect(() => lireLien(`#rando=1&n=2&t=${t}`)).toThrow();
  expect(() => lireLien(ecrireLien(rando(2), ADRESSE)!.replace('2027-07-10', '2027-99-99'))).toThrow();
  expect(contientLien('GR 107')).toBe(false);
});
