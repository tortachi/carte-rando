import 'fake-indexeddb/auto';
import { removeTile } from 'leaflet.offline';
import { expect, it } from 'vitest';
import { compterManquantes, tuilesPour, verifierCartes } from '../src/lib/cartes';
import * as db from '../src/lib/db';
import { cleTuile } from '../src/lib/tiles';
import type { Randonnee } from '../src/types';

const rando: Randonnee = { id: 'c', nom: 'Cartes', creeLe: 0, ligne: [[6.9, 45.45], [6.901, 45.45]], profil: [], pois: [], nuits: [], manques: [], cartes: true };

it('ne croit plus « complètes » si le téléphone a effacé des images', async () => {
  const { gabarit, tuiles } = tuilesPour(rando.ligne);
  await db.enregistrerRandonnee(rando);
  expect(await compterManquantes(gabarit, tuiles)).toBe(tuiles.length);
  for (const t of tuiles) await db.enregistrerTuile(gabarit, t, cleTuile(gabarit, t), new Blob(['x']));
  expect(await verifierCartes(rando)).toBeNull();
  await removeTile(cleTuile(gabarit, tuiles[3]!));
  expect(await compterManquantes(gabarit, tuiles)).toBe(1);
  expect((await verifierCartes(rando))?.cartes).toBe(false);
  expect((await db.lireRandonnee('c'))?.cartes).toBe(false);
  // Jamais téléchargées, ou déjà connues comme incomplètes : rien à corriger.
  expect(await verifierCartes({ ...rando, cartes: undefined })).toBeNull();
});
