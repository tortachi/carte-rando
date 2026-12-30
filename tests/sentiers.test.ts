import { describe, expect, it } from 'vitest';
import { annoncesPrevues } from '../src/lib/annonces';
import { delicatsDevant, direConnu } from '../src/lib/difficulte';
import type { Element } from '../src/lib/sources/overpass';
import { niveauDe, trierSentiers } from '../src/lib/sources/sentiers';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee } from '../src/types';

/** Position à tant de mètres à l'est et au nord du départ. */
const a = (est: number, nord = 0): Position => [6 + est / (111_195 * Math.cos((45 * Math.PI) / 180)), 45 + nord / 111_195];
const voie = (tags: Record<string, string>, ...points: Position[]): Element => ({ type: 'way', id: Math.random(), tags: { highway: 'path', ...tags }, geometry: points.map(([lon, lat]) => ({ lon, lat })) });
const ligne = [a(0), a(1000), a(2000)];

describe('difficulté des sentiers', () => {
  it('suit le sentier du parcours, même dessiné 10 m à côté, et ignore ceux qui le croisent', () => {
    const d = trierSentiers([
      voie({ sac_scale: 'mountain_hiking' }, a(0, 10), a(1000, 10)),
      voie({ sac_scale: 'alpine_hiking' }, a(1000, 10), a(1500, 10)),
      voie({ sac_scale: 'difficult_alpine_hiking' }, a(300, -500), a(300, 500)),
      voie({ sac_scale: 'demanding_alpine_hiking' }, a(0, 60), a(2000, 60)),
    ], ligne);
    expect(d.passages).toEqual([{ type: 'sentier', niveau: 4, de: expect.closeTo(1000, -2), a: expect.closeTo(1500, -2), position: expect.any(Array) }]);
    expect(d.metres.map((m) => Math.round(m / 100))).toEqual([0, 10, 0, 5, 0, 0]);
    expect(direConnu(d, 2000)).toMatch(/non renseignée sur 2[3-6] %/);
  });
  it('voit une échelle de 8 m, un câble et un gué dessiné d’un point', () => {
    const d = trierSentiers([
      voie({ ladder: 'yes' }, a(400), a(408)), voie({ safety_rope: 'yes', sac_scale: 'hiking' }, a(700), a(760)),
      voie({ ladder: 'no', ford: 'no' }, a(900), a(990)),
      { type: 'node', id: 1, lon: a(1200)[0], lat: a(1200)[1], tags: { ford: 'stepping_stones' } },
      { type: 'node', id: 2, lon: a(1300, 200)[0], lat: a(1300, 200)[1], tags: { ford: 'yes' } },
    ], ligne);
    expect(d.passages.map((p) => [p.type, Math.round(p.de / 100)])).toEqual([['echelle', 4], ['cable', 7], ['gue', 12]]);
  });
  it('compte les deux passages d’un aller-retour', () => {
    const d = trierSentiers([voie({ sac_scale: 'demanding_mountain_hiking' }, a(500), a(800))], [a(0), a(1000), a(0)]);
    expect(d.passages.map((p) => Math.round(p.de / 100))).toEqual([5, 12]);
  });
  it('sans rien dans OpenStreetMap, ne promet rien', () => {
    const d = trierSentiers([], ligne);
    expect([d.passages, direConnu(d, 2000)]).toEqual([[], 'Difficulté non renseignée dans OpenStreetMap.']);
    expect(niveauDe({ sac_scale: 'hiking;alpine_hiking' })).toBe(4);
    expect(niveauDe({ sac_scale: 'inconnu' })).toBe(0);
  });
  it('prévient 300 m avant, mais pas pour un sentier peu visible', () => {
    const rando = { id: 'r', nom: '', creeLe: 0, ligne, profil: [], pois: [], nuits: [], manques: [], difficulte: { metres: [0, 0, 0, 0, 0, 0], passages: [
      { type: 'flou', de: 600, a: 900, position: a(600) }, { type: 'echelle', de: 1000, a: 1010, position: a(1000) }] } } as Randonnee;
    const dites = annoncesPrevues(rando, 2000, REGLAGES_PAR_DEFAUT).filter((x) => x.id.startsWith('delicat'));
    expect(dites).toMatchObject([{ d: 700, texte: 'Attention, dans 300 mètres : Échelle ou barreaux.' }]);
    expect(delicatsDevant(rando.difficulte, 950).map((p) => p.type)).toEqual(['echelle']);
  });
});
