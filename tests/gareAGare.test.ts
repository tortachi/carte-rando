import { afterEach, expect, it, vi } from 'vitest';
import { enchainer, garesARelier, relier } from '../src/lib/gareAGare';
import { longueur } from '../src/lib/geo';
import type { PoiSurTrace, Position, Randonnee, Transport } from '../src/types';

const lat = (km: number) => 45 + km / 111.195;
const trait = (de: number, a: number): Position[] => Array.from({ length: Math.round(Math.abs(a - de) * 5) + 1 }, (_, i) => [6, lat(de + (Math.sign(a - de) * i) / 5)] as Position);
const gare = (id: string, km: number, bouts: Partial<Transport>): Transport => ({ id, nom: `Gare ${id}`, type: 'train', position: [6, lat(km)], d: 0, ecart: 0, ...bouts });
const biv: PoiSurTrace = { id: 'biv-4000', nom: 'Bivouac', type: 'refuge', detail: '', position: [6, lat(6)], d: 4000, ecart: 0 };
const ligne = trait(2, 12);
const rando: Randonnee = {
  id: 'a', nom: 'GR 9 (10,0 km)', creeLe: 1, ligne, profil: [{ d: 0, alt: 500 }, { d: longueur(ligne), alt: 900 }], pois: [biv], nuits: ['biv-4000', 'disparu'], manques: [], depart: '2027-09-15',
  gares: [gare('A', 0, { depart: { vol: 2000, pied: 2000 } }), gare('B', 15, { depart: { vol: 13_000 }, arrivee: { vol: 3000, pied: 3000 } }), gare('C', 2, { depart: { vol: 90, pied: 100 } }), gare('D', 60, { depart: { vol: 40_000 } })],
};
afterEach(() => vi.unstubAllGlobals());

it('propose les gares reliables à pied, des deux côtés d’une boucle', () => {
  const noms = (r: Pick<Randonnee, 'ligne' | 'gares'>) => { const g = garesARelier(r); return [g.depart.map((x) => x.gare.id), g.arrivee.map((x) => x.gare.id)]; };
  expect(noms(rando)).toEqual([['A'], ['B']]);
  expect(garesARelier(rando).arrivee[0]!.pied).toBe(3000);
  expect(noms({ ...rando, ligne: [...ligne, ...ligne.slice().reverse()] })).toEqual([['A'], ['A']]);
});

it('garde profil et tracé de la même longueur, petit trou compris', () => {
  const [a, b] = [trait(0, 2), trait(2.1, 5)];
  const r = enchainer([{ ligne: a, profil: [{ d: 0, alt: 1 }, { d: longueur(a), alt: 2 }] }, { ligne: b, profil: [{ d: 0, alt: 3 }, { d: longueur(b), alt: 4 }] }]);
  expect(r.profil.at(-1)!.d).toBeCloseTo(longueur(r.ligne), 3);
  expect(r.profil[2]!.d).toBeCloseTo(2100, -1);
});

const service = (chemin: (de: Position, a: Position) => Position[]) => vi.fn(async (url: string) => {
  const u = new URL(url);
  if (u.pathname.includes('itineraire')) {
    const p = (k: string) => u.searchParams.get(k)!.split(',').map(Number) as Position;
    const l = chemin(p('start'), p('end'));
    return new Response(JSON.stringify({ distance: longueur(l), geometry: { coordinates: l } }));
  }
  if (u.pathname.includes('altimetrie') || u.pathname.includes('elevation')) return new Response(JSON.stringify({ elevations: u.searchParams.get('lon')!.split('|').map(() => 480) }));
  return new Response('', { status: 404 });
});

it('crée une nouvelle rando de gare à gare, bivouac décalé, sans toucher à l’ancienne', async () => {
  vi.stubGlobal('fetch', service((de, a) => trait((de[1] - 45) * 111.195, (a[1] - 45) * 111.195)));
  const avant = structuredClone(rando);
  const r = await relier(rando, rando.gares![0], rando.gares![1]);
  expect(longueur(r.ligne) / 1000).toBeCloseTo(15, 1);
  expect(r.profil.at(-1)!.d).toBeCloseTo(longueur(r.ligne), 0);
  expect(r.pois.find((p) => p.id === 'biv-4000')!.d).toBeCloseTo(6000, -1);
  expect(r).toMatchObject({ nuits: ['biv-4000'], depart: '2027-09-15' });
  expect(r.nom).toBe('GR 9 (15 km)');
  expect([r.id === rando.id, r.gares, rando]).toEqual([false, undefined, avant]);
});

it('refuse un chemin qui prend le bateau', async () => {
  vi.stubGlobal('fetch', service((de, a) => [de, a]));
  await expect(relier({ ...rando }, gare('E', -3, { depart: { vol: 5000, pied: 5000 } }), undefined)).rejects.toThrow();
});
