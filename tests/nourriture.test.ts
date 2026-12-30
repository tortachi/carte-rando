import { describe, expect, it } from 'vitest';
import { etapesDe } from '../src/lib/etapes';
import { longueur } from '../src/lib/geo';
import { prevoirVivres } from '../src/lib/nourriture';
import { avecPassages } from '../src/lib/passages';
import { fusionner } from '../src/lib/ravitaillement';
import { passagesCommerces } from '../src/lib/sources/commerces';
import { passagesPois } from '../src/lib/sources/logements';
import { REGLAGES_PAR_DEFAUT as r, type Commerce, type PoiSurTrace, type Position, type Randonnee } from '../src/types';

const P = (km: number, nord = 0): Position => [6 + km / 78.63, 45 + nord / 111.195];
const droite = (km: number): Position[] => Array.from({ length: km * 10 + 1 }, (_, i) => P(i / 10));
const allerRetour = (km: number): Position[] => [...droite(km), ...droite(km).reverse().slice(1)];
const poi = (id: string, km: number, detail = 'cabane'): PoiSurTrace => ({ id, nom: `Lieu ${id}`, type: 'refuge', detail, position: P(km), d: km * 1000, ecart: 0 });
const commerce = (id: string, km: number, nature = 'épicerie'): Commerce => ({ id, nom: id, type: 'courses', nature, position: P(km), d: km * 1000, ecart: 0 });
const rando = (x: Partial<Randonnee>): Randonnee => ({ id: 'r', nom: 'r', creeLe: 1, ligne: droite(40), profil: [], pois: [], nuits: [], manques: [], commerces: [], ...x });

describe('aller-retour', () => {
  const ligne = allerRetour(10);
  it('compte un refuge à chaque passage, et l’on peut dormir au retour', () => {
    const pois = passagesPois(ligne, [poi('5', 4)]);
    expect(pois.map((p) => [p.id, p.nom, Math.round(p.d / 100)])).toEqual([['5', 'Lieu 5', 40], ['5~2', 'Lieu 5 · 2e passage', 160]]);
    expect(etapesDe(rando({ ligne, pois, nuits: ['5', '5~2'] }), r).map((e) => Math.round(e.a / 100))).toEqual([40, 160, 200]);
    expect(passagesPois(ligne, pois)).toEqual(pois);
  });
  it('garde la distance connue quand le lieu était situé au retour', () => {
    expect(passagesPois(ligne, [{ ...poi('5', 4), d: 16_000 }]).map((p) => [p.id, p.nom])).toEqual([['5~2', 'Lieu 5'], ['5', 'Lieu 5 · 2e passage']]);
  });
  it('n’invente rien : ligne simple, demi-tour tout proche, lacets', () => {
    expect(passagesPois(droite(10), [poi('5', 4)])).toHaveLength(1);
    expect(passagesPois(ligne, [poi('5', 9.7)])).toHaveLength(1);
    const lacets = Array.from({ length: 20 }, (_, k) => [P(k % 2 ? 0.3 : 0, k * 0.15), P(k % 2 ? 0 : 0.3, k * 0.15)]).flat();
    expect(avecPassages(lacets, [{ ...poi('5', 0), d: longueur(lacets) / 2 }])).toHaveLength(1);
  });
  it('mesure le retour au bon kilomètre sur un sentier sinueux', () => {
    const aller = Array.from({ length: 400 }, (_, i) => P(i * 0.02, (i % 2) * 0.02));
    const l = [...aller, ...aller.slice(0, -1).reverse()];
    const total = longueur(l);
    const [a, b] = avecPassages(l, [{ ...poi('5', 0), d: total * 0.2 }]);
    expect(Math.abs(a!.d + b!.d - total)).toBeLessThan(60);
    expect(avecPassages(l, [{ ...poi('5', 0), d: total * 0.2 }])).toHaveLength(2);
  });
  it('retrouve départ et arrivée d’une boucle', () => {
    const boucle = [...droite(5), ...Array.from({ length: 51 }, (_, i) => P(5 - i / 10, 3)), P(0)];
    expect(avecPassages(boucle, [poi('e', 0)]).map((p) => Math.round(p.d / 1000))).toEqual([0, 16]);
  });
  it('garde le numéro des commerces, et les retire aux deux passages', () => {
    const c = passagesCommerces(ligne, [commerce('osm-node-1', 4)]);
    expect(c.map((x) => x.id)).toEqual(['osm-node-1', 'osm-node-1']);
    expect(passagesCommerces(ligne, c)).toEqual(c);
    expect(fusionner(c, [], 3500, 4500, 1)).toEqual([]);
  });
});

describe('nourriture', () => {
  const pois = [poi('a', 10), poi('b', 20), poi('c', 30)];
  const nuits = ['a', 'b', 'c'];
  const somme = (v: ReturnType<typeof prevoirVivres>) => v!.achats.map((a) => [a.commerce?.nom ?? 'départ', a.repas.matin, a.repas.midi, a.repas.soir]);
  it('porte tout quand il n’y a pas d’épicerie', () => {
    const v = prevoirVivres(rando({ pois, nuits }), r)!;
    expect(somme(v)).toEqual([['départ', 3, 4, 3]]);
    // 3 × 0,2 + 4 × 0,45 + 3 × 0,35 = 3,45 journées de 700 g.
    expect(v.achats[0]!.kg).toBeCloseTo(3.45 * 0.7);
    expect(v.jours.map((j) => Number(j.kg.toFixed(3)))).toEqual([2.415, 1.715, 1.015, 0.315]);
  });
  it('n’emporte que jusqu’à l’épicerie suivante, juste après la nuit comprise', () => {
    const v = prevoirVivres(rando({ pois, nuits, commerces: [commerce('Vival', 21)] }), r)!;
    expect(somme(v)).toEqual([['départ', 1, 2, 1], ['Vival', 2, 2, 2]]);
    expect(v.achats[1]!.jour).toBe(1);
  });
  it('ne compte ni une fromagerie, ni une épicerie signalée fermée', () => {
    const v = prevoirVivres(rando({ pois, nuits, commerces: [commerce('Tomme', 15, 'fromagerie'), commerce('Fermé', 21)], signalements: [{ commerce: 'Fermé', nom: '', nature: '', position: P(21), motif: 'ferme', le: '2026-07-01' }] }), r);
    expect(somme(v)).toEqual([['départ', 3, 4, 3]]);
  });
  it('laisse les repas du refuge gardé, si on le veut', () => {
    const x = rando({ pois: [poi('a', 10), poi('b', 20, 'refuge gardé · 2000 m'), poi('c', 30)], nuits });
    expect(somme(prevoirVivres(x, r))).toEqual([['départ', 2, 4, 2]]);
    expect(somme(prevoirVivres(x, { ...r, repasRefuge: false }))).toEqual([['départ', 3, 4, 3]]);
  });
  it('compte les jours de repos, et se tait sans la liste des commerces', () => {
    expect(somme(prevoirVivres(rando({ pois, nuits: ['a', 'a'] }), r))).toEqual([['départ', 2, 3, 2]]);
    const { commerces: _, ...sans } = rando({ pois });
    expect(prevoirVivres(sans, r)).toBeNull();
  });
});
