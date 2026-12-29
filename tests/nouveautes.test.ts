import { describe, expect, it, vi, afterEach } from 'vitest';
import { proposerNuits } from '../src/lib/etapes';
import { numeroGr, lienGr } from '../src/lib/gr';
import { ajouterJours } from '../src/lib/dates';
import { aSurveiller, meteoEtape, pointsHauts, releverMeteo } from '../src/lib/meteo';
import { versFiche } from '../src/lib/sources/refuges';
import { REGLAGES_PAR_DEFAUT, type Meteo, type MeteoJour, type PoiSurTrace, type Position } from '../src/types';

// Terrain plat à 3 km/h : 6 h = 18 km.
const refuge = (id: string, km: number): PoiSurTrace => ({ id, nom: id, type: 'refuge', detail: '', position: [0, 45], d: km * 1000, ecart: 0 });
const proposer = (kms: number[], total: number) =>
  proposerNuits([], kms.map((k) => refuge(`k${k}`, k)), total * 1000, REGLAGES_PAR_DEFAUT);

describe('nuits proposées', () => {
  it('ne propose rien quand tout tient dans la journée', () => {
    expect(proposer([5, 10], 15)).toEqual({ nuits: [], depasse: false });
  });
  it('prend le moins de jours, avec des journées équilibrées', () => {
    // 30 km : couper à 14 (14 + 16) vaut mieux qu'à 18 (18 + 12) ; un seul arrêt suffit.
    expect(proposer([8, 14, 18, 24], 30)).toEqual({ nuits: ['k14'], depasse: false });
  });
  it('signale une étape trop longue quand les refuges manquent', () => {
    expect(proposer([25], 40)).toEqual({ nuits: ['k25'], depasse: true });
  });
  it('ignore les points d’eau comme lieux de nuit', () => {
    const eau: PoiSurTrace = { ...refuge('eau', 15), type: 'eau' };
    expect(proposerNuits([], [eau], 30_000, REGLAGES_PAR_DEFAUT).nuits).toEqual([]);
  });
});

const jour = (date: string, plus: Partial<MeteoJour> = {}): MeteoJour => ({ date, code: 1, tmin: 4, tmax: 12, pluie: 0, proba: 0, rafales: 20, ...plus });
const meteo: Meteo = {
  releveLe: 0,
  points: [
    { d: 2000, alt: 1800, position: [0, 45], jours: [jour('2026-12-30')] },
    { d: 8000, alt: 2500, position: [0, 45], jours: [jour('2026-12-30', { tmin: -9 })] },
  ],
};

describe('météo', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('prend le point le plus haut de l’étape, sinon le plus proche', () => {
    expect(meteoEtape(meteo, '2026-12-30', 0, 10_000)?.alt).toBe(2500);
    expect(meteoEtape(meteo, '2026-12-30', 0, 5000)?.alt).toBe(1800);
    expect(meteoEtape(meteo, '2026-12-30', 3000, 4000)?.alt).toBe(1800);
    expect(meteoEtape(meteo, '2027-02-01', 0, 10_000)).toBeNull();
  });
  it('garde un point haut par tronçon de 5 km', () => {
    const ligne: Position[] = [[6, 45], [6.2, 45]];
    const profil = [0, 2000, 4000, 7000, 9000, 14_000].map((d, i) => ({ d, alt: [100, 900, 300, 400, 1200, 50][i]! }));
    expect(pointsHauts(ligne, profil).map((p) => p.alt)).toEqual([900, 1200, 50]);
  });
  it('lit la réponse d’Open-Meteo, pour un ou plusieurs points', async () => {
    const daily = { time: ['2026-12-30'], weather_code: [71], temperature_2m_max: [-1], temperature_2m_min: [-8], precipitation_sum: [3], precipitation_probability_max: [60], wind_gusts_10m_max: [70] };
    const appel = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ daily }) });
    vi.stubGlobal('fetch', appel);
    const m = await releverMeteo([{ d: 0, alt: 2000, position: [6, 45] }]);
    expect(m.points[0]!.jours[0]).toMatchObject({ date: '2026-12-30', tmin: -8, rafales: 70 });
    expect(aSurveiller(m.points[0]!.jours[0]!)).toEqual(['neige', 'vent fort', 'gel']);
    expect(String(appel.mock.calls[0]![0])).toContain('elevation=2000');
  });
});

describe('fiche refuge', () => {
  it('garde l’utile et repère les numéros de téléphone', () => {
    const f = versFiche({
      id: 1, geometry: { coordinates: [6, 45] },
      properties: {
        nom: 'R', proprio: { valeur: 'Gardien\r\nTél : 04 79 08 25 23' }, acces: { valeur: '?' }, remarque: { valeur: 'Poêle.' },
        info_comp: { eau: { nom: 'Eau', valeur: 'Non' }, manque_un_mur: { nom: 'Manque un mur', valeur: 'Non' }, places: { nom: 'Places', valeur: 4 } },
        date: { derniere_modif: '2026-07-29 16:44:53+02' },
      },
    });
    expect(f).toEqual({ remarque: 'Poêle.', contact: 'Gardien\nTél : 04 79 08 25 23', equipements: ['Eau : Non'], telephones: ['04 79 08 25 23'], majLe: '2026-07-29' });
  });
});

it('reconnaît le numéro d’un GR, pas les GR de Pays ni les variantes', () => {
  expect([numeroGr('GR 55'), numeroGr('Tour de Corse GR®20'), numeroGr('GR de Pays'), numeroGr('GR 5A')]).toEqual(['55', '20', undefined, undefined]);
  expect(lienGr('05')).toBe('https://www.gr-infos.com/gr5.htm');
  expect(ajouterJours('2026-12-31', 1)).toBe('2027-01-01');
});
