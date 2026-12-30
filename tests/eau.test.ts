import { describe, expect, it } from 'vitest';
import { ecrireLitres, faitChaud, litres, plusLongSansEau } from '../src/lib/eau';
import { pointsEau } from '../src/lib/lieux';
import { ecrirePartage, lirePartage } from '../src/lib/partage';
import { tempsRetour } from '../src/lib/secours';
import { trierEau } from '../src/lib/sources/eau';
import type { Element } from '../src/lib/sources/overpass';
import { tempsRestant } from '../src/lib/temps';
import type { Lieu, Position, Randonnee } from '../src/types';

const ligne: Position[] = [[6, 45], [6.1, 45]];
const el = (id: number, tags: Record<string, string>, lon = 6.05, lat = 45): Element => ({ type: 'node', id, lat, lon, tags });
const ign = (id: string, lon: number): Lieu => ({ id, nom: 'Fontaine', categorie: 'eau', nature: 'Fontaine', position: [lon, 45], d: (lon - 6) * 78_600, ecart: 0 });
const allure = { vitesseKmh: 3, monteeMh: 400 };

describe('eau potable', () => {
  it('ne garde que les points ouverts à tous, et dit ce qu’on en sait', () => {
    const l = trierEau([
      el(1, { amenity: 'drinking_water' }), el(2, { natural: 'spring', drinking_water: 'no' }), el(3, { natural: 'spring', drinking_water: 'untreated' }),
      el(4, { tourism: 'camp_site', drinking_water: 'yes' }), el(7, { amenity: 'toilets', drinking_water: 'no' }), el(5, { amenity: 'drinking_water', access: 'private' }), el(6, { amenity: 'drinking_water' }, 6.05, 45.01),
    ], ligne);
    expect(l.map((x) => [x.id, x.nom, x.potable])).toEqual([['osm-node-1', 'Eau potable', true], ['osm-node-2', 'Eau non potable', false], ['osm-node-3', 'Eau à traiter', undefined]]);
  });
  it('remplace la fontaine de l’IGN, et écarte celle qui est dite mauvaise', () => {
    const osm = trierEau([el(1, { amenity: 'drinking_water' }, 6.02), el(2, { amenity: 'fountain', drinking_water: 'no' }, 6.05)], ligne);
    expect(pointsEau([], [ign('a', 6.0201), ign('b', 6.0501), ign('c', 6.08), ...osm]).map((e) => [e.nom, e.potable])).toEqual([['Eau potable', true], ['Fontaine', undefined]]);
  });
  it('garde l’information dans un partage', () => {
    const r: Randonnee = { id: 'a', nom: 'A', creeLe: 1, ligne, profil: [], pois: [], nuits: [], manques: [], cartes: false, lieux: trierEau([el(1, { amenity: 'drinking_water' })], ligne) };
    expect(lirePartage(ecrirePartage(r)).lieux![0]!.potable).toBe(true);
  });
});

it('compte l’eau en heures de marche', () => {
  expect([litres(0.5), litres(3), litres(3.2), litres(3, true)].map(ecrireLitres)).toEqual(['1 litre', '1,5 litre', '2 litres', '3 litres']);
  const jour = { date: '2027-07-01', code: 0, tmin: 10, tmax: 28, pluie: 0, proba: 0, rafales: 0 };
  const meteo = { releveLe: 0, points: [{ d: 0, alt: 0, position: ligne[0]!, jours: [jour] }] };
  expect([faitChaud(meteo, ['2027-07-01']), faitChaud(meteo, ['2027-07-02']), faitChaud(undefined, ['2027-07-01'])]).toEqual([true, false, false]);
  // 3 km qui montent de 1200 m sont plus longs que 5 km de plat.
  const r = { ligne, pois: [], commerces: [], lieux: [{ ...ign('a', 6), d: 3000 }], profil: [{ d: 0, alt: 0 }, { d: 3000, alt: 1200 }, { d: 8000, alt: 1200 }] } as unknown as Randonnee;
  expect(plusLongSansEau(r, 8000, allure)).toMatchObject({ de: 0, a: 3000, heures: 4 });
});

describe('descentes raides', () => {
  const profil = [{ d: 0, alt: 2478 }, { d: 3530, alt: 1360 }];
  it('coûtent plus que le plat, dans les deux sens de marche', () => {
    // Refuge de la Caverne Dufour → Le Bloc : 3,5 km et 1118 m de descente, longtemps annoncés en 1 h 11.
    expect(tempsRestant(profil, 0, 3530, allure).heures).toBeCloseTo(1118 / 500, 2);
    const montee = [{ d: 0, alt: 1360 }, { d: 3530, alt: 2478 }];
    expect(tempsRetour(montee, 3530, 0, allure).heures).toBeCloseTo(1118 / 500, 2);
    expect(tempsRestant(montee, 0, 3530, allure).heures).toBeCloseTo(3.53 / 3 + 1118 / 400, 2);
  });
  it('se découpent sans changer le total, et une pente douce ne coûte rien', () => {
    const [a, b] = [tempsRestant(profil, 0, 1100, allure), tempsRestant(profil, 1100, 3530, allure)];
    expect(a.heures + b.heures).toBeCloseTo(1118 / 500, 2);
    expect(tempsRestant([{ d: 0, alt: 500 }, { d: 6000, alt: 0 }], 0, 6000, allure).heures).toBe(2);
  });
});
