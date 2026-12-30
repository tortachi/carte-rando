import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import * as db from '../src/lib/db';
import { cleTuile, telecharger, tuileDe, tuilesCouloir } from '../src/lib/tiles';
import type { Position, Randonnee } from '../src/types';

const gabarit = 'https://exemple.test/{z}/{x}/{y}.png';
const ligne: Position[] = [[6.9, 45.45], [6.92, 45.45]];
const rando = (id: string): Randonnee => ({ id, nom: id, creeLe: 1, ligne, profil: [], pois: [], nuits: [], manques: [] });

it('couvre chaque point du tracé, au niveau le plus détaillé aussi', () => {
  const cles = new Set(tuilesCouloir(ligne, [17]).map((t) => `${t.x}/${t.y}`));
  for (const p of ligne) expect(cles.has(`${tuileDe(p, 17).x}/${tuileDe(p, 17).y}`)).toBe(true);
});

it('compte les échecs, remplace les tuiles absentes, et reprend là où il en était', async () => {
  const tuiles = [1, 2, 3].map((x) => ({ x, y: 1, z: 9 }));
  const gardees = new Set<string>();
  const options = {
    gabarit,
    presente: async (c: string) => gardees.has(c),
    enregistrer: async (_: unknown, c: string) => gardees.add(c),
  };
  const bilan = await telecharger(tuiles, {
    ...options,
    obtenir: async (u) =>
      u.includes('/1/1.png') ? { statut: 'erreur' } : u.includes('/2/1.png') ? { statut: 'absente' } : { statut: 'ok', blob: new Blob(['x']) },
  });
  expect(bilan).toMatchObject({ faites: 2, echecs: 1, absentes: 1 });
  let demandes = 0;
  await telecharger(tuiles, { ...options, obtenir: async () => (demandes++, { statut: 'ok', blob: new Blob(['x']) }) });
  expect(demandes).toBe(1);
});

it('en supprimant une randonnée, garde les tuiles qu’une autre utilise', async () => {
  const [commune, seule] = [{ x: 1, y: 1, z: 9 }, { x: 2, y: 2, z: 9 }];
  for (const t of [commune, seule]) await db.enregistrerTuile(gabarit, t, cleTuile(gabarit, t), new Blob(['x']));
  for (const id of ['un', 'deux']) await db.enregistrerRandonnee(rando(id));
  await db.associerTuiles('un', [cleTuile(gabarit, commune), cleTuile(gabarit, seule)]);
  await db.associerTuiles('deux', [cleTuile(gabarit, commune)]);
  await db.supprimerRandonnee('un');
  expect(await db.tuilePresente(cleTuile(gabarit, commune))).toBe(true);
  expect(await db.tuilePresente(cleTuile(gabarit, seule))).toBe(false);
  expect((await db.listerRandonnees()).map((r) => r.id)).toEqual(['deux']);
});

it('supprime les cartes d’une rando sans toucher à la rando ni aux cartes partagées', async () => {
  const [commune, seule] = [{ x: 5, y: 5, z: 9 }, { x: 6, y: 6, z: 9 }];
  for (const t of [commune, seule]) await db.enregistrerTuile(gabarit, t, cleTuile(gabarit, t), new Blob(['x']));
  await db.enregistrerRandonnee(rando('a'));
  await db.associerTuiles('a', [cleTuile(gabarit, commune), cleTuile(gabarit, seule)]);
  await db.associerTuiles('b', [cleTuile(gabarit, commune)]);
  await db.supprimerCartes('a');
  expect([await db.tuilePresente(cleTuile(gabarit, commune)), await db.tuilePresente(cleTuile(gabarit, seule))]).toEqual([true, false]);
  expect((await db.lireRandonnee('a'))?.nom).toBe('a');
});

// Chrome répond « DataError » quand le disque est réellement plein (constaté sur un petit disque).
it.each(['QuotaExceededError', 'DataError'])('s’arrête proprement quand le téléphone est plein (%s)', async (erreur) => {
  const enregistrer = vi.fn(async () => { throw new DOMException('plein', erreur); });
  const bilan = await telecharger([1, 2, 3].map((x) => ({ x, y: 1, z: 9 })), {
    gabarit, parallele: 3,
    presente: async () => false,
    obtenir: async () => ({ statut: 'ok', blob: new Blob(['x']) }),
    enregistrer,
  });
  expect(bilan).toMatchObject({ plein: true, faites: 0 });
  expect(enregistrer).toHaveBeenCalledTimes(1);
});
