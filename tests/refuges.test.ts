import { expect, it, vi } from 'vitest';
import { poisLeLong } from '../src/lib/sources/refuges';

it('écarte les refuges détruits ou fermés', async () => {
  const features = ['', 'Détruit', 'Détruite', 'Fermée', 'Clés à récupérer avant'].map((etat, id) => ({
    id,
    geometry: { coordinates: [6.9, 45.45] },
    properties: { nom: `n${id}`, etat: { valeur: etat } },
  }));
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ features })));
  const pois = await poisLeLong([[6.9, 45.45], [6.91, 45.45]]);
  expect(pois.map((p) => p.id)).toEqual(['0', '4']);
  vi.unstubAllGlobals();
});
