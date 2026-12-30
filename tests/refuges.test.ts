import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PoiSurTrace, Reglages } from '../src/types';
import { estCamping, estGarde, proposerNuits } from '../src/lib/etapes';
import { replis } from '../src/lib/secours';
import { hebergementsLeLong } from '../src/lib/sources/logements';
import { fichesLeLong, sansCodes } from '../src/lib/sources/refuges';

it('écarte les refuges détruits ou fermés', async () => {
  const features = ['', 'Détruit', 'Détruite', 'Fermée', 'Clés à récupérer avant'].map((etat, id) => ({
    id,
    geometry: { coordinates: [6.9, 45.45] },
    properties: { nom: `n${id}`, etat: { valeur: etat } },
  }));
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ features })));
  const pois = await fichesLeLong([[6.9, 45.45], [6.91, 45.45]], 500);
  expect(pois.filter((p) => !p.hors).map((p) => p.poi.id)).toEqual(['0', '4']);
  vi.unstubAllGlobals();
});

describe('hébergements de l’IGN', () => {
  const ligne: [number, number][] = [[6.9, 45.4], [7.1, 45.4]];
  const ign = (id: string, nature: string, detail: string | null, nom: string | null, lon: number, lat = 45.4) => ({ properties: { cleabs: id, nature, nature_detaillee: detail, toponyme: nom, etat_de_l_objet: 'En service', date_modification: '2024-04-09T00:00:00' }, geometry: { type: 'Point', coordinates: [lon, lat] } });
  const info = (id: number, nom: string, type: string, lon: number, etat = '') => ({ id, geometry: { coordinates: [lon, 45.4] }, properties: { nom, type: { valeur: type }, etat: { valeur: etat } } });
  const repondre = (panne = false) => vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('refuges.info')) return new Response(JSON.stringify({ features: [info(1, 'Refuge du Lac', 'refuge gardé', 6.92), info(2, 'Gîte des Cimes', "gîte d'étape", 6.96, 'Fermé')] }));
    if (panne) return new Response('', { status: 500 });
    return new Response(JSON.stringify({ features: [
      ign('a', 'Refuge', 'Refuge gardé', 'Refuge le Lac', 6.925), ign('b', 'Hébergement de loisirs', "Gîte d'étape", 'les Cimes', 6.9605),
      ign('c', 'Hébergement de loisirs', "Gîte d'étape", 'le Silence', 7), ign('d', 'Camping', null, 'la Prade', 7.0002, 45.405), ign('e', 'Camping', 'Parc résidentiel de loisirs', 'Parc', 7),
      ign('f', 'Camping', null, 'trop loin', 7, 45.42),
    ] }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('complète refuges.info sans doublon ni refuge fermé', async () => {
    repondre();
    const { pois, ignLu } = await hebergementsLeLong(ligne);
    expect(ignLu).toBe(true);
    expect(pois.map((p) => p.nom)).toEqual(['Refuge du Lac', 'Gîte le Silence', 'Camping la Prade']);
    expect(pois[2]!.detail).toMatch(/^camping · à 5\d0 m du parcours · ouverture à vérifier$/);
    expect(pois.map((p) => [estGarde(p), estCamping(p)])).toEqual([[true, false], [true, false], [false, true]]);
  });
  it('garde les anciens si l’IGN est en panne', async () => {
    repondre();
    const { pois: anciens } = await hebergementsLeLong(ligne);
    repondre(true);
    const { pois, ignLu } = await hebergementsLeLong(ligne, anciens);
    expect([ignLu, pois.length]).toEqual([false, 3]);
  });
  it('ne compte pas sur un camping pour s’abriter ni pour proposer une nuit', () => {
    const camping = { id: 'ign-d', nom: 'Camping', type: 'refuge', detail: 'camping', position: [7, 45.4], d: 20_000, ecart: 0 } satisfies PoiSurTrace;
    const allure = { vitesseKmh: 4, monteeMh: 300, heuresParJour: 5 };
    expect(proposerNuits([], [camping], 40_000, allure as Reglages).nuits).toEqual([]);
    expect(replis([camping], [], 10_000, 40_000, allure).some((r) => r.poi)).toBe(false);
  });
});

it('retire les codes de mise en forme des remarques, pas les crochets utiles', () => {
  expect(sansCodes('[u]Dates 2025 :[/]\n[b]6 juin[/b], voir [url=https://a.test/x]le site[/url] [2 places]')).toBe('Dates 2025 :\n6 juin, voir le site (https://a.test/x) [2 places]');
});
