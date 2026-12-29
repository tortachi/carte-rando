import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { actualiser } from '../src/lib/actualiser';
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
  expect(sansReseau?.echecs).toEqual(['refuges', 'météo', 'lieux à voir', 'échappatoires', 'relief 3D', 'zones réglementées']);
  expect((await lireRandonnee('a'))?.nuits).toEqual(['1']);

  vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) =>
    url.includes('refuges.info') ? { ok: true, json: async () => ({ features: [] }) } : { ok: false, status: 500 }));
  const bilan = await actualiser('a');
  expect(bilan?.retirees).toEqual(['Refuge fermé depuis']);
  expect(bilan?.echecs).toEqual(['gîtes et campings', 'météo', 'lieux à voir', 'échappatoires', 'relief 3D', 'zones réglementées']);
  expect((await lireRandonnee('a'))?.nuits).toEqual([]);
});
