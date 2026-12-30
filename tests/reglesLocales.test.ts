import { expect, it } from 'vitest';
import { avisBivouac, emplacements } from '../src/lib/bivouac';
import { interditsLocaux, reglesLocales } from '../src/lib/reglesLocales';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee, type Sortie } from '../src/types';

const r = { ...REGLAGES_PAR_DEFAUT, tente: true };
/** 4 km d'ouest en est, centrés sur le point. */
const rando = ([x, y]: Position, x2: Partial<Randonnee> = {}): Randonnee => ({
  id: 'r', nom: 'r', creeLe: 1, ligne: Array.from({ length: 41 }, (_, i): Position => [x + (i - 20) * 0.00127, y]), profil: [{ d: 0, alt: 1000 }, { d: 4000, alt: 1000 }], pois: [], nuits: [], manques: [], zones: [], sorties: [], ...x2,
});
const avis = (p: Position, x: Partial<Randonnee> = {}) => avisBivouac(rando(p, x), 2000, r);
const ACHARD: Position = [5.90165, 45.11394];
const ROBERT: Position = [5.91425, 45.1319];

it('Chamrousse : lac Achard interdit de mai à octobre, lacs Robert admis', () => {
  expect(avis(ACHARD, { depart: '2027-07-10' })).toMatchObject({ etat: 'interdit', lien: expect.stringContaining('lac-achard') });
  expect(avis(ACHARD, { depart: '2027-04-30' }).etat).toBe('interdit'); // la nuit suivante est en mai
  expect(avis(ACHARD, { depart: '2027-11-02' }).etat).toBe('libre');
  expect(avis(ACHARD).etat).toBe('interdit'); // sans date, on prévient
  expect(avis(ROBERT, { depart: '2027-07-10' })).toMatchObject({ etat: 'libre', texte: expect.stringContaining('19 h à 9 h') });
});
it('Revel : la Pra interdite, ailleurs à plus d’une heure des routes', () => {
  expect(avis([5.9405, 45.1585])).toMatchObject({ etat: 'interdit', texte: expect.stringContaining('refuge de la Pra') });
  const route = (d: number): Sortie => ({ id: 's', d, route: 'D1', metres: 500, plus: 0, moins: 0, trace: [] });
  const crozet: Position = [5.905, 45.169];
  expect(avis(crozet).etat).toBe('permis');
  expect(avis(crozet, { sorties: [route(2200)] }).etat).toBe('interdit');
  expect(avis(crozet, { sorties: undefined } as unknown as Partial<Randonnee>).etat).toBe('verifier');
});
it('Morvan : rives des lacs interdites, à vérifier autour, admis ailleurs', () => {
  const settons: Position = [4.06857, 47.18179];
  expect(avis(settons).etat).toBe('interdit');
  expect(reglesLocales([4.0686, 47.215], null).map((x) => x.nom)).toEqual(['Parc du Morvan']);
  expect(avis([4.0, 47.05])).toMatchObject({ etat: 'libre', texte: expect.stringContaining('accord du propriétaire') });
});
it('ne dit rien ailleurs, et les zones protégées gardent le dernier mot', () => {
  expect(reglesLocales([2.35, 48.85], null)).toEqual([]);
  expect(avis([5.89, 45.075], { zones: [{ id: 'FR3600001', nom: 'Lac Luitel', type: 'reserve', passages: [{ de: 0, a: 4000, entree: ACHARD }] }] })).toMatchObject({ etat: 'interdit', texte: expect.stringContaining('Luitel') });
});
it('liste les portions interdites et n’y propose aucune nuit', () => {
  const x = rando(ACHARD, { depart: '2027-07-10' });
  const [p] = interditsLocaux(x, ['2027-07-10']);
  expect(p!.regle.nom).toBe('Lac Achard et Arselle');
  expect(p!.a - p!.de).toBeGreaterThan(400);
  expect(emplacements(x, r, null).every((e) => e.d < p!.de || e.d > p!.a)).toBe(true);
});
