import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { actualiser, actualiserCommerces } from '../src/lib/actualiser';
import { enregistrerRandonnee, lireRandonnee } from '../src/lib/db';
import type { Randonnee } from '../src/types';

const rando: Randonnee = {
  id: 'a', nom: 'Essai', creeLe: 0, manques: [],
  ligne: [[6, 45], [6.1, 45]],
  profil: [{ d: 0, alt: 1000 }, { d: 7850, alt: 1500 }],
  pois: [{ id: '1', nom: 'Refuge fermé depuis', type: 'refuge', detail: '', position: [6.05, 45], d: 3900, ecart: 0 }],
  nuits: ['1'],
};
afterEach(() => vi.unstubAllGlobals());

it('retire la nuit d’un refuge qui n’est plus proposé, et garde tout hors réseau', async () => {
  await enregistrerRandonnee(rando);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('hors ligne')));
  const sansReseau = await actualiser('a');
  expect(sansReseau?.echecs).toEqual(['refuges', 'météo', 'lieux à voir', 'échappatoires', 'relief 3D', 'zones réglementées', 'gares', 'sommets', 'alpages', 'routes']);
  expect((await lireRandonnee('a'))?.nuits).toEqual(['1']);

  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) =>
    url.includes('refuges.info') ? { ok: true, json: async () => ({ features: [] }) } : { ok: false, status: 500 }));
  const bilan = await actualiser('a');
  expect(bilan?.retirees).toEqual(['Refuge fermé depuis']);
  expect(bilan?.echecs).toEqual(['gîtes et campings', 'météo', 'lieux à voir', 'échappatoires', 'relief 3D', 'zones réglementées', 'gares', 'sommets', 'alpages', 'routes']);
  expect((await lireRandonnee('a'))?.nuits).toEqual([]);
});

it('garde l’ancienne liste de commerces si le service ne répond pas', async () => {
  const commerces = [{ id: 'osm-node-1', nom: 'Épicerie', type: 'courses' as const, nature: 'épicerie', position: [6.05, 45] as [number, number], d: 3900, ecart: 0 }];
  await enregistrerRandonnee({ ...rando, commerces });
  vi.stubGlobal('fetch', async () => new Response('', { status: 504 }));
  await expect(actualiserCommerces('a')).rejects.toThrow('504');
  expect((await lireRandonnee('a'))?.commerces).toEqual(commerces);
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ elements: [] })));
  expect((await actualiserCommerces('a'))?.commerces).toEqual([]);
});
it('enregistre chaque donnée dès qu’elle arrive, sans attendre la plus lente', async () => {
  await enregistrerRandonnee({ ...rando, id: 'lent' });
  let debloquer = () => {};
  const bloque = new Promise<never>((_, ko) => { debloquer = () => ko(new TypeError('coupé')); });
  vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) =>
    url.includes('open-meteo') ? bloque
      : Promise.resolve(url.includes('refuges.info') || url.includes('patrinat') ? { ok: true, status: 200, json: async () => ({ features: [] }) } : { ok: false, status: 500 })));
  let zones: unknown;
  const fini = actualiser('lent', (r) => { zones = r.zones; });
  await vi.waitFor(() => expect(zones).toEqual([]));
  expect((await lireRandonnee('lent'))?.zones).toEqual([]);
  debloquer();
  expect((await fini)?.echecs).toContain('météo');
});
it('comble les altitudes manquantes par endroits, sans jamais en perdre', async () => {
  const base = { ...rando, id: 'trous', profil: [{ d: 0, alt: 700 }, { d: 500, alt: null }, { d: 1000, alt: null }] };
  await enregistrerRandonnee(base);
  const service = (alt: number) => vi.fn().mockImplementation(async (url: string) =>
    url.includes('altimetrie') ? new Response(JSON.stringify({ elevations: Array(100).fill(alt) })) : Promise.reject(new TypeError('hors ligne')));
  // Hors de la couverture de l'IGN, et l'autre service en panne : l'ancien profil reste.
  vi.stubGlobal('fetch', service(-99999));
  expect((await actualiser('trous'))!.rando.profil).toEqual(base.profil);
  vi.stubGlobal('fetch', service(800));
  const { profil } = (await actualiser('trous'))!.rando;
  expect(profil.length).toBeGreaterThan(1);
  expect(profil.every((p) => p.alt === 800)).toBe(true);
});
