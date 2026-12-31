import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { cleLot, reliefFinGarde, tuilesSurcouche } from '../src/lib/cartes';
import * as db from '../src/lib/db';
import { finesseUtile, grain, parent } from '../src/lib/finesse';
import { CALQUE_RELIEF } from '../src/lib/fonds';
import { chercherPentes } from '../src/lib/pentes';
import { compacter, finsSous, Relief, tuilesRelief, tuilesReliefFin } from '../src/lib/relief';
import { cleTuile, tuileDe } from '../src/lib/tiles';
import type { Position, Randonnee } from '../src/types';

const ligne: Position[] = [[6.9, 45.4], [6.93, 45.41]];
const rando = (id: string): Randonnee => ({ id, nom: id, creeLe: 0, ligne, profil: [], pois: [], nuits: [], manques: [] });
afterEach(() => vi.unstubAllGlobals());

it('images fines : pas sur un écran ordinaire, ni en économie de données', () => {
  vi.stubGlobal('devicePixelRatio', 1);
  expect(finesseUtile()).toBe(false);
  vi.stubGlobal('devicePixelRatio', 3);
  expect(finesseUtile()).toBe(true);
  vi.stubGlobal('navigator', { connection: { saveData: true } });
  expect(finesseUtile()).toBe(false);
  expect(grain(18, true)).toEqual({ tileSize: 128, zoomOffset: 1, maxNativeZoom: 17 });
  expect(grain(16, false)).toEqual({ tileSize: 256, zoomOffset: 0, maxNativeZoom: 16 });
});

it('retrouve l’image d’avant, avec l’adresse même où elle est rangée', () => {
  const t = tuileDe(ligne[0]!, 17);
  expect(parent(cleTuile(CALQUE_RELIEF.url, t))).toEqual({ url: cleTuile(CALQUE_RELIEF.url, tuileDe(ligne[0]!, 16)), i: t.x % 2, j: t.y % 2 });
  expect(parent('blob:https://exemple.test/1')).toBeNull();
});

const remplir = (cles: string[], altitude: number) => new Map(cles.map((k) => [k, compacter(new Float32Array(65_536).fill(altitude))]));

it('le relief fin passe avant l’autre près du tracé, et le laisse servir ailleurs', () => {
  const relief = new Relief(remplir(tuilesRelief(ligne), 1000));
  expect(relief.altitude(ligne[0]!)).toBe(1000);
  for (const [k, t] of remplir(tuilesReliefFin(ligne), 1010)) relief.affiner(k, t);
  expect(relief.altitude(ligne[0]!)).toBe(1010);
  expect(relief.altitude([6.8, 45.45])).toBe(1000);
});

it('chaque image de la 3D trouve les morceaux fins qu’elle touche', () => {
  const fins = new Set(tuilesReliefFin(ligne));
  for (const z of [12, 14]) for (const p of ligne) {
    const sous = finsSous(tuileDe(p, z));
    const pas = 180 / 2 ** 13;
    const k = `13/${Math.floor((p[0] + 180) / pas)}/${Math.floor((90 - p[1]) / pas)}`;
    expect(sous).toContain(k);
    expect(fins.has(k)).toBe(true);
    expect(sous.length).toBeLessThan(40);
  }
});

it('le relief fin gardé ne change pas les pentes calculées, et part avec la rando', async () => {
  await db.enregistrerRandonnee(rando('a'));
  for (const [k, t] of remplir(tuilesRelief(ligne), 1000)) await db.enregistrerRelief(k, t);
  const avant = await chercherPentes((await db.lireRelief(ligne))!, ligne);
  const [k, t] = [...remplir(tuilesReliefFin(ligne), 3000)][0]!;
  await db.enregistrerRelief(k, t);
  const relu = (await db.lireRelief(ligne))!;
  expect(relu.altitude(ligne[0]!)).toBe(1000);
  expect(await chercherPentes(relu, ligne)).toEqual(avant);
  await db.supprimerRandonnee('a');
  expect(await db.lireTuileRelief(k)).toBeUndefined();
});

it('le relief très fin ne s’affiche hors ligne que complet', async () => {
  const { gabarit, tuiles } = tuilesSurcouche('reliefFin', ligne);
  expect(new Set(tuiles.map((x) => x.z))).toEqual(new Set([17]));
  expect(new Set(tuilesSurcouche('relief', ligne).tuiles.map((x) => x.z))).toEqual(new Set([11, 12, 13, 14, 15, 16]));
  await db.associerTuiles(cleLot('a', 'reliefFin'), tuiles.map((x) => cleTuile(gabarit, x)));
  for (const x of tuiles.slice(1)) await db.enregistrerTuile(gabarit, x, cleTuile(gabarit, x), new Blob(['x']));
  expect(await reliefFinGarde(ligne)).toBe(false);
  await db.enregistrerTuile(gabarit, tuiles[0]!, cleTuile(gabarit, tuiles[0]!), new Blob(['x']));
  expect(await reliefFinGarde(ligne)).toBe(true);
});
