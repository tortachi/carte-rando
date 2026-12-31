import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import * as db from '../src/lib/db';
import { assembler, lireSauvegarde, restaurer, sauvegarder } from '../src/lib/sauvegarde';
import { REGLAGES_PAR_DEFAUT, type Randonnee } from '../src/types';

const rando = (id: string, x: Partial<Randonnee> = {}): Randonnee => ({
  id, nom: `Été ${id} 🏔️`, creeLe: 5, ligne: [[6.9, 45.45], [7, 45.45]], profil: [{ d: 0, alt: 900 }], pois: [], nuits: [], manques: [], sac: ['eau'], sacPerso: ['Jumelles'], cartes: true, releves: { cartes: 1, relief: 2, lieux: 3 }, ...x,
});
const point = (id: string, date: number): db.PointJournal => ({ rando: id, date, position: [6.95, 45.45], precision: 5, d: 100 });
const photo = (id: string, r: string, texte: string): db.Photo => ({ id, rando: r, date: 10, legende: 'Col & lac', position: [6.95, 45.45], d: 50, image: new Blob([texte], { type: 'image/jpeg' }) });
const contenu = (id: string) => ({ creeLe: 1, reglages: { ...REGLAGES_PAR_DEFAUT, seuilM: 45 }, randos: [{ rando: rando(id), journal: [point(id, 1), point(id, 2)], avancement: 70 }] });

beforeEach(async () => {
  for (const r of await db.listerRandonnees()) await db.supprimerRandonnee(r.id);
});

describe('fichier', () => {
  it('rend chaque image et chaque donnée à l’identique', async () => {
    const lu = await lireSauvegarde(assembler(contenu('a'), [photo('1', 'a', 'première\n'), photo('2', 'a', 'é')]));
    expect(await Promise.all([0, 1].map((i) => lu.image(i).text()))).toEqual(['première\n', 'é']);
    expect(lu.contenu.photos[0]).toMatchObject({ id: '1', legende: 'Col & lac', d: 50 });
    expect(lu.contenu.randos[0]).toMatchObject({ avancement: 70, journal: [{ date: 1 }, { date: 2 }], rando: { nom: 'Été a 🏔️', sac: ['eau'], sacPerso: ['Jumelles'] } });
  });
  it('refuse un fichier tronqué, étranger ou incohérent', async () => {
    const bon = assembler(contenu('a'), [photo('1', 'a', 'image')]);
    const mauvais = [bon.slice(0, bon.size - 1), bon.slice(0, 80), new Blob(['bonjour']), new Blob([]), new Blob(['carte-rando-sauvegarde 1 2\n[]']), assembler(contenu('a'), [photo('1', 'inconnue', 'x')])];
    for (const f of mauvais) await expect(restaurer(f)).rejects.toThrow();
    expect(await db.listerRandonnees()).toEqual([]);
  });
  it('remplace les réglages absurdes par ceux d’origine', async () => {
    const c = contenu('a');
    const lu = await lireSauvegarde(assembler({ ...c, reglages: { ...c.reglages, vitesseKmh: -1, soleil: 'oui' as never } }, []));
    expect(lu.contenu.reglages).toEqual({ ...REGLAGES_PAR_DEFAUT, seuilM: 45 });
  });
});

it('ramène randos, traces et réglages sur un téléphone vide, sans prétendre avoir les cartes', async () => {
  await db.enregistrerRandonnee(rando('a'));
  await db.ajouterAuJournal(point('a', 1));
  await db.ecrireValeur('avancement:a', 70);
  const { fichier, abimes } = await sauvegarder();
  expect(abimes).toEqual([]);
  await db.supprimerRandonnee('a');
  expect(await restaurer(fichier)).toEqual({ randos: 1, traces: 0, photos: 0, abimes: [] });
  const r = (await db.lireRandonnee('a'))!;
  expect([r.cartes, r.releves, r.creeLe]).toEqual([undefined, { lieux: 3 }, 5]);
  expect([(await db.lireJournal('a')).length, await db.lireValeur('avancement:a')]).toEqual([1, 70]);
});

it('n’écrase rien, et n’ajoute que les photos manquantes', async () => {
  await db.enregistrerRandonnee(rando('a', { nom: 'Ma version' }));
  await db.ecrireValeur('avancement:a', 999);
  await db.ecrireValeur('reglages', { ...REGLAGES_PAR_DEFAUT, seuilM: 20 });
  await db.enregistrerPhoto({ ...photo('1', 'a', 'x'), legende: 'Ma légende' });
  const fichier = assembler(contenu('a'), [photo('1', 'a', 'image'), photo('2', 'a', 'image')]);
  expect(await restaurer(fichier)).toEqual({ randos: 0, traces: 1, photos: 1, abimes: [] });
  expect((await db.lireRandonnee('a'))!.nom).toBe('Ma version');
  expect([await db.lireValeur('avancement:a'), (await db.lireReglages()).seuilM]).toEqual([70, 20]); // la trace du fichier est plus récente : son avancement aussi
  expect((await db.listerPhotos('a')).map((p) => p.legende)).toEqual(['Ma légende', 'Col & lac']);
  expect(await restaurer(fichier)).toEqual({ randos: 0, traces: 0, photos: 0, abimes: [] });
});

it('garde tout ce qui est lisible, et nomme le reste', async () => {
  const c = contenu('a');
  c.randos = [
    { ...c.randos[0]!, rando: rando('a', { profil: [{ d: NaN, alt: 900 }], depart: '2027-07-10' }), journal: [point('a', 1), { ...point('a', 2), precision: NaN }] },
    { rando: rando('b', { ligne: [[NaN, 45], [7, 45]] }), journal: [], avancement: 0 },
    { rando: rando('c'), journal: [], avancement: 0 },
  ];
  const photos = [photo('1', 'b', 'perdue'), photo('2', 'c', 'gardée')];
  const bilan = await restaurer(assembler(c, photos));
  expect(bilan).toMatchObject({ randos: 2, photos: 1 });
  expect(bilan.abimes).toEqual([expect.stringMatching(/Été a.*en partie/), expect.stringMatching(/illisibles : 1/), expect.stringMatching(/Été b.*non reprise/)]);
  expect(await db.lireRandonnee('a')).toMatchObject({ profil: [], manques: ['relief'], depart: '2027-07-10', sac: ['eau'] });
  expect(await db.lireRandonnee('b')).toBeUndefined();
  // Décalage compris : l'image de la rando perdue est sautée. (La copie de fake-indexeddb perd les Blob.)
  expect(await (await lireSauvegarde(assembler(c, photos))).image(0).text()).toBe('gardée');
});

it('ne ressuscite pas une trace plus ancienne, et garde le tracé commencé', async () => {
  await db.enregistrerRandonnee(rando('a'));
  await db.ajouterAuJournal(point('a', 9));
  await db.ecrireValeur('avancement:a', 999);
  await db.ecrireValeur('dessin', null);
  const dessin = { base: null, dessin: { points: [[6, 45], [6.1, 45]] as [number, number][], troncons: [{ ligne: [[6, 45], [6.1, 45]] as [number, number][], droit: true }] } };
  expect(await restaurer(assembler({ ...contenu('a'), dessin }, []))).toMatchObject({ randos: 0, traces: 0 });
  expect([(await db.lireJournal('a')).length, await db.lireValeur('avancement:a')]).toEqual([1, 999]);
  expect(await db.lireValeur('dessin')).toEqual(dessin);
});
