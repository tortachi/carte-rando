import { describe, expect, it } from 'vitest';
import { ensoleillement, lumiere, positionSoleil } from '../src/lib/ensoleillement';
import { cumul } from '../src/lib/geo';
import { echappatoires, pointsEau } from '../src/lib/lieux';
import { montees, monteeSuivante } from '../src/lib/montee';
import { compacter, Relief, tuilesRelief } from '../src/lib/relief';
import { creerProche, emprises, type Entite } from '../src/lib/sources/bdtopo';
import { classer, versLieu } from '../src/lib/sources/lieux';
import { trouverSorties } from '../src/lib/sources/sorties';
import { REGLAGES_PAR_DEFAUT, type Lieu, type PoiSurTrace, type Position } from '../src/types';

describe('montées', () => {
  // Montée de 300 m avec un replat descendant de 10 m, descente de 200 m, puis montée de 100 m.
  const profil = [[0, 1000], [1000, 1150], [1200, 1140], [3000, 1300], [4000, 1100], [5000, 1200]].map(([d, alt]) => ({ d: d!, alt: alt! }));
  const cotes = montees(profil);
  it('ne coupe pas une montée sur un petit replat', () => {
    expect(cotes.map((c) => [c.de, c.a, c.haut - c.bas])).toEqual([[0, 3000, 300], [4000, 5000, 100]]);
  });
  it('annonce la suivante, puis ce qui reste de celle en cours', () => {
    expect(monteeSuivante(cotes, profil, 3500, REGLAGES_PAR_DEFAUT)).toMatchObject({ numero: 2, dans: 500, plus: 100, pente: 10, faite: 0 });
    const enCours = monteeSuivante(cotes, profil, 1200, REGLAGES_PAR_DEFAUT)!;
    expect(enCours).toMatchObject({ dans: 0, plus: 160 });
    expect(enCours.faite).toBeCloseTo(0.47, 1);
    expect(monteeSuivante(cotes, profil, 5000, REGLAGES_PAR_DEFAUT)).toBeNull();
  });
});

describe('soleil', () => {
  const ici: Position = [6.9, 45.4];
  const minuteRelief = (altitude: (lon: number, lat: number) => number) => {
    const tuiles = new Map<string, Uint16Array>();
    for (const k of tuilesRelief([ici, [6.93, 45.4]])) {
      const [z, x, y] = k.split('/').map(Number) as [number, number, number];
      const pas = 180 / 2 ** z / 256;
      tuiles.set(k, compacter(Float32Array.from({ length: 65_536 }, (_, i) => altitude((x * 256 + (i % 256) + 0.5) * pas - 180, 90 - (y * 256 + Math.floor(i / 256) + 0.5) * pas))));
    }
    return new Relief(tuiles);
  };
  const plat = minuteRelief(() => 1000);
  // Mur de 1500 m de haut, environ 2,2 km au sud.
  const mur = minuteRelief((_, lat) => (lat < 45.38 ? 2500 : 1000));
  const midi = new Date('2026-12-21T11:30:00Z');

  it('place le soleil au bon endroit au solstice d’hiver', () => {
    const s = positionSoleil(ici, midi);
    expect(s.azimut).toBeCloseTo(180, 0);
    expect(s.hauteur).toBeCloseTo(90 - 45.4 - 23.44, 1);
  });
  it('relit les altitudes et signale l’inconnu', () => {
    expect(plat.altitude(ici)).toBeCloseTo(1000, 1);
    expect(plat.altitude([0, 0])).toBeNull();
    expect(compacter(Float32Array.from([-99999]))[0]).toBe(0xffff);
  });
  it('voit l’ombre d’une montagne au sud, à midi en hiver mais pas en été', () => {
    expect([lumiere(plat, ici, midi), lumiere(mur, ici, midi)]).toEqual(['soleil', 'ombre']);
    expect(lumiere(mur, ici, new Date('2026-06-21T11:30:00Z'))).toBe('soleil');
    expect(lumiere(plat, ici, new Date('2026-12-21T22:00:00Z'))).toBe('nuit');
  });
  it('additionne les heures de l’étape, sans trou', () => {
    const ligne: Position[] = [ici, [6.93, 45.4]];
    const total = cumul(ligne)[1]!;
    const e = ensoleillement(plat, ligne, [], 0, total, new Date('2026-12-21T10:00:00Z'), REGLAGES_PAR_DEFAUT)!;
    expect(e.troncons).toHaveLength(1);
    expect(e.troncons[0]!.a).toBeCloseTo(total, 0);
    expect(e.heures.soleil).toBeCloseTo((total / 3000) * 1.25, 2);
    expect(e.dernierSoleil).not.toBeNull();
  });
});

const ligne: Position[] = [[6.9, 45.4], [6.92, 45.4], [6.94, 45.4]];
const entite = (id: string, nature: string, coordinates: unknown, plus = {}, type = 'LineString'): Entite =>
  ({ properties: { cleabs: id, nature, ...plus }, geometry: { type, coordinates } });

describe('échappatoires', () => {
  const parcours = entite('t1', 'Sentier', [[6.9, 45.4, 2000], [6.92, 45.4, 2000]]);
  const suite = entite('t2', 'Sentier', [[6.92, 45.4, 2000], [6.94, 45.4, 2000]]);
  const sentier = entite('s', 'Sentier', [[6.92, 45.4, 2000], [6.92, 45.41, 1900]]);
  const route = (acces: string) => entite('r', 'Route à 1 chaussée', [[6.92, 45.41, 1900], [6.93, 45.41, 1900]], { acces_vehicule_leger: acces, cpx_numero: 'D87' });
  it('trouve le sentier qui descend à la route, une seule fois, au bon carrefour', () => {
    const [s, ...autres] = trouverSorties([parcours, suite, sentier, sentier, route('Libre')], ligne);
    expect(autres).toEqual([]);
    expect(s).toMatchObject({ route: 'D87', plus: 0, moins: 100 });
    expect(s!.d).toBeCloseTo(cumul(ligne)[1]!, 0);
    expect(s!.metres).toBeCloseTo(1112, -1);
    expect([s!.trace[0], s!.trace.at(-1)]).toEqual([[6.92, 45.4], [6.92, 45.41]]);
  });
  it('ignore une route fermée aux voitures', () => {
    expect(trouverSorties([parcours, suite, sentier, route('Physiquement impossible')], ligne)).toEqual([]);
  });
  it('compte le trajet sur le tracé, montée du demi-tour comprise', () => {
    const base = { metres: 0, plus: 0, moins: 0, route: 'route', trace: [[6.9, 45.4]] as Position[] };
    const profil = [{ d: 0, alt: 1400 }, { d: 3000, alt: 1000 }, { d: 6000, alt: 1000 }];
    const r = echappatoires([{ ...base, id: 'avant', d: 0 }, { ...base, id: 'apres', d: 6000 }], profil, 3000, REGLAGES_PAR_DEFAUT);
    expect(r.map((x) => [x.sortie.id, x.heures])).toEqual([['apres', 1], ['avant', 2]]);
  });
});

describe('lieux de l’IGN', () => {
  it('range par catégorie et écarte ce qui n’est pas à voir', () => {
    expect([['Point de vue', "Table d'orientation"], ['Monument', 'Monument aux morts'], ['Source captée', ''], ["Point d'eau", 'Réservoir'], ['Camping', ''], ['Culte chrétien', 'Chapelle']].map(([n, d]) => classer(n!, d!)))
      .toEqual(['vue', null, null, null, null, 'patrimoine']);
  });
  it('mesure un lac depuis sa rive la plus proche et garde date et précision', () => {
    const lac = entite('l', 'Lac', [[[6.92, 45.42], [6.92, 45.403], [6.93, 45.42], [6.92, 45.42]]], { toponyme: 'Lac Vert', importance: '3', date_modification: '2021-09-11T00:00:00Z', precision_planimetrique: 20 }, 'Polygon');
    const l = versLieu(lac, creerProche(ligne, 800))!;
    expect(l).toMatchObject({ nom: 'Lac Vert', categorie: 'nature', remarquable: true, majLe: '2021-09-11', precision: 20, position: [6.92, 45.403] });
    expect(l.ecart).toBeCloseTo(334, -1);
  });
  it('réunit l’eau des deux sources sans doublon', () => {
    const poi = { id: '1', nom: 'Source A', type: 'eau', detail: '', position: [6.9, 45.4], ecart: 0, d: 1000, fiche: { equipements: [], telephones: [], majLe: '2024-08-10' } } satisfies PoiSurTrace;
    const eau = (id: string, d: number) => ({ id, nom: id, categorie: 'eau', d }) as Lieu;
    expect(pointsEau([poi], [eau('double', 1030), eau('autre', 500)]).map((p) => p.nom)).toEqual(['autre', 'Source A']);
    // À sec : ni elle, ni la même vue par l'IGN ; une autre fontaine plus loin reste proposée.
    const seche = { ...poi, id: '2', detail: "point d'eau · 1440 m · Tari définitivement" };
    const ici = (id: string, lat: number) => ({ ...eau(id, 1000), position: [6.9, lat] }) as Lieu;
    expect(pointsEau([seche], [ici('la même', 45.4002), ici('plus loin', 45.402)]).map((p) => p.nom)).toEqual(['plus loin']);
    expect(pointsEau([poi])[0]!.source).toMatch(/^refuges\.info, fiche modifiée le .*2024$/);
  });
});

it('couvre tout le tracé par petits rectangles', () => {
  const es = emprises([[6.9, 45.4], [7.1, 45.4]], 500);
  expect(es.length).toBeGreaterThan(2);
  for (const x of [6.9, 6.97, 7.05, 7.1]) expect(es.some(([o, s, e, n]) => o < x && x < e && s < 45.4 && 45.4 < n)).toBe(true);
});
