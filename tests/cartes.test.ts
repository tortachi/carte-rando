import 'fake-indexeddb/auto';
import { removeTile } from 'leaflet.offline';
import { expect, it } from 'vitest';
import { cleLot, compterManquantes, tuilesPour, tuilesSurcouche, verifierCartes } from '../src/lib/cartes';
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

it('relief et pentes sont rangés à part de la carte, et partent avec la rando', async () => {
  const lots = [{ lot: 'c', ...tuilesPour(rando.ligne) }, ...(['relief', 'pentesIgn'] as const).map((id) => ({ lot: cleLot('c', id), ...tuilesSurcouche(id, rando.ligne) }))];
  await db.enregistrerRandonnee(rando);
  for (const { lot, gabarit, tuiles } of lots) {
    await db.associerTuiles(lot, tuiles.map((t) => cleTuile(gabarit, t)));
    for (const t of tuiles) await db.enregistrerTuile(gabarit, t, cleTuile(gabarit, t), new Blob(['x']));
  }
  const restantes = () => Promise.all(lots.map(async (l) => l.tuiles.length - (await compterManquantes(l.gabarit, l.tuiles))));
  await db.supprimerCartes(cleLot('c', 'relief'));
  expect(await restantes()).toEqual([lots[0]!.tuiles.length, 0, lots[2]!.tuiles.length]);
  await db.supprimerRandonnee('c');
  expect(await restantes()).toEqual([0, 0, 0]);
});
