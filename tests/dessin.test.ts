import { afterEach, describe, expect, it, vi } from 'vitest';
import { ajouter, allerRetour, appliquerVariante, DESSIN_VIDE, deplacer, estFerme, grandDetour, horsChemin, ligneDe, PasDeChemin, retirer, versTrace, type Chemin, type Dessin } from '../src/lib/dessin';
import { distance, longueur } from '../src/lib/geo';
import { chercherLieu } from '../src/lib/sources/toponymes';
import type { Position } from '../src/types';

/** Kilomètres est et nord d'un point fixe. */
const P = (x: number, y: number): Position => [6 + x / (111.195 * Math.cos(Math.PI / 4)), 45 + y / 111.195];
/** Un quadrillage : on va d'abord vers l'est, puis vers le nord ; les chemins passent tous les 100 m. */
const grille = (p: Position): Position => { const r = (v: number) => Math.round(v * 10) / 10; return P(r((p[0] - 6) * 111.195 * Math.cos(Math.PI / 4)), r((p[1] - 45) * 111.195)); };
const chemin: Chemin = vi.fn(async (de, a) => { const [d, f] = [grille(de), grille(a)]; return [d, [f[0], d[1]] as Position, f]; });
const suite = async (points: Position[], droit = false): Promise<Dessin> => { let d = DESSIN_VIDE; for (const p of points) d = await ajouter(d, p, droit, chemin); return d; };
const continu = (d: Dessin) => d.troncons.every((t, i) => distance(t.ligne[0]!, d.points[i]!) < 1 && distance(t.ligne.at(-1)!, d.points[i + 1]!) < 1);
afterEach(() => vi.unstubAllGlobals());

describe('tracer', () => {
  it('suit les chemins et pose les points dessus, départ compris', async () => {
    const d = await suite([P(0.02, 0.01), P(1, 0.97), P(2, 1)]);
    expect(distance(d.points[0]!, P(0, 0))).toBeLessThan(1);
    expect(distance(d.points[1]!, P(1, 1))).toBeLessThan(1);
    expect([continu(d), Math.round(longueur(ligneDe(d)) / 100)]).toEqual([true, 30]);
  });
  it('refuse un point loin de tout chemin, et ignore deux touches au même endroit', async () => {
    const d = await suite([P(0, 0), P(1, 0)]);
    await expect(ajouter(d, P(2, 0), false, async (a, b) => [a, [b[0], b[1] + 0.01]])).rejects.toBeInstanceOf(PasDeChemin);
    await expect(ajouter(d, P(2, 0), false, async (a, b) => [[a[0], a[1] + 0.01], b])).rejects.toMatchObject({ depart: true });
    await expect(ajouter(d, P(2, 0), false, async () => undefined)).rejects.toBeInstanceOf(PasDeChemin);
    expect(await ajouter(d, d.points[1]!, false, chemin)).toBe(d);
  });
  it('relie en ligne droite hors chemin, et le compte à part', async () => {
    let d = await ajouter(await suite([P(0, 0), P(1, 0)]), P(1.55, 0.55), true, chemin);
    d = await ajouter(d, P(2, 1), false, chemin);
    expect(horsChemin(d)).toBeCloseTo(778, -1);
    expect(continu(d)).toBe(true);
  });
  it('déplace et retire un point sans trou dans le tracé', async () => {
    const d = await suite([P(0, 0), P(1, 0), P(2, 0), P(3, 0)]);
    for (const i of [0, 1, 3]) {
      const x = await deplacer(d, i, P(i, 1.02), chemin);
      expect([x.points.length, x.troncons.length, continu(x)]).toEqual([4, 3, true]);
      expect(distance(x.points[i]!, P(i, 1))).toBeLessThan(5);
      const y = await retirer(d, i, chemin);
      expect([y.points.length, y.troncons.length, continu(y)]).toEqual([3, 2, true]);
    }
    expect(await retirer(await suite([P(0, 0)]), 0, chemin)).toEqual(DESSIN_VIDE);
  });
  it('signale un grand détour, seulement sur ce qui vient d’être ajouté', async () => {
    const d = await suite([P(0, 0), P(1, 0)]);
    const x = await ajouter(d, P(1.2, 0), false, async (a, b) => [a, P(1, 3), b]);
    expect(grandDetour(d, x)!.chemin).toBeGreaterThan(5000);
    expect([grandDetour(DESSIN_VIDE, d), grandDetour(x, await ajouter(x, P(2, 0), false, chemin))]).toEqual([null, null]);
  });
  it('revient par le même chemin, relief retourné', async () => {
    const d = await suite([P(0, 0), P(1, 0), P(1, 2)]);
    d.troncons[0]!.profil = [{ d: 0, alt: 100 }, { d: 1000, alt: 300 }];
    const r = allerRetour(d);
    expect([r.points.length, r.troncons.length, continu(r), estFerme(r), estFerme(d)]).toEqual([5, 4, true, true, false]);
    expect(r.troncons[3]!.profil!.map((p) => p.alt)).toEqual([300, 100]);
    expect(longueur(ligneDe(r))).toBeCloseTo(6000, -2);
  });
});

describe('variante', () => {
  const base = Array.from({ length: 101 }, (_, i) => P(i / 10, 0));
  it('remplace la partie contournée, quel que soit le sens du dessin', async () => {
    const detour = [P(2, 0), P(2, 1), P(4, 1), P(4, 0)];
    const nord: Chemin = async (a, b) => [a, b];
    let d = DESSIN_VIDE;
    for (const p of detour) d = await ajouter(d, p, false, nord);
    let inverse = DESSIN_VIDE;
    for (const p of detour.slice().reverse()) inverse = await ajouter(inverse, p, false, nord);
    for (const x of [d, inverse]) {
      const v = appliquerVariante(base, x)!;
      expect([Math.round(v.de / 100), Math.round(v.a / 100)]).toEqual([20, 40]);
      expect(longueur(v.ligne)).toBeCloseTo(12_000, -2);
      expect([distance(v.ligne[0]!, base[0]!), distance(v.ligne.at(-1)!, base.at(-1)!)].every((m) => m < 1)).toBe(true);
    }
  });
  it('attend que le dessin rejoigne le parcours', async () => {
    expect(appliquerVariante(base, await suite([P(2, 0)]))).toBeNull();
    expect(appliquerVariante(base, await suite([P(2, 0), P(3, 1)]))).toBeNull();
  });
  it('garde le numéro du GR', () => {
    expect(versTrace('X (variante)', base, { nom: 'X', source: 'ign', morceaux: [base], ref: 'GR 5' })).toMatchObject({ source: 'dessin', ref: 'GR 5' });
  });
});

it('lit les lieux de l’IGN, nature et commune comprises', async () => {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ features: [
    { geometry: { coordinates: [6.1, 45.1] }, properties: { toponym: 'Lac Blanc', category: ['lac', "plan d'eau"], city: ['Huez'], postcode: ['38750'] } },
    { geometry: { coordinates: [5.5, 45] }, properties: { toponym: 'Villard', category: ['administratif', 'commune'], postcode: ['38250'] } }, { geometry: { coordinates: [0, 0] }, properties: {} },
  ] })));
  expect((await chercherLieu('x')).map((l) => [l.nom, l.detail])).toEqual([['Lac Blanc', 'lac · Huez · 38'], ['Villard', 'commune · 38']]);
});
