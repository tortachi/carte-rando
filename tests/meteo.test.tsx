import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LigneMeteo, { LigneNuit } from '../src/components/LigneMeteo';
import { useMeteoFraiche } from '../src/hooks/useMeteoFraiche';
import { aSurveiller, meteoEtape, meteoNuit, peuSure, releverMeteo, risquesNuit, vieille } from '../src/lib/meteo';
import { ecrirePartage, lirePartage } from '../src/lib/partage';
import type { Meteo, MeteoJour, Randonnee } from '../src/types';

const H = 3_600_000;
const heure = (i: number) => new Date(Date.UTC(2027, 6, 1) + i * H).toISOString().slice(0, 16);
/** Deux jours : orage de 14 h à 18 h le premier, nuit à 2 °C avec 70 km/h de vent. */
const reponse = () => ({
  daily: { time: ['2027-07-01', '2027-07-02'], weather_code: [95, 1], temperature_2m_max: [18, 20], temperature_2m_min: [6, 2], precipitation_sum: [12, 0], precipitation_probability_max: [80, 0], wind_gusts_10m_max: [70, 20] },
  hourly: {
    time: Array.from({ length: 48 }, (_, i) => heure(i)),
    weather_code: Array.from({ length: 48 }, (_, i) => (i >= 15 && i <= 18 ? 95 : 1)),
    temperature_2m: Array.from({ length: 48 }, (_, i) => (i === 29 ? 2 : 10)),
    precipitation: Array.from({ length: 48 }, (_, i) => (i === 20 ? 9 : i === 21 ? 1.5 : 0)),
    wind_gusts_10m: Array.from({ length: 48 }, (_, i) => (i === 32 ? 70 : i === 33 ? 99 : 10)),
  },
});
const servir = () => {
  const f = vi.fn(async (url: string) => {
    const n = new URL(url).searchParams.get('latitude')!.split(',').length;
    return new Response(JSON.stringify(n > 1 ? Array.from({ length: n }, reponse) : reponse()));
  });
  vi.stubGlobal('fetch', f);
  return f;
};
afterEach(() => vi.unstubAllGlobals());

describe('heures de la prévision', () => {
  it('tire l’orage et la nuit des heures, chacune décrivant celle qui précède', async () => {
    const f = servir();
    const [un, deux] = (await releverMeteo([{ d: 0, alt: 2400, position: [6, 45] }])).points[0]!.jours;
    expect(new URL(f.mock.calls[0]![0]).searchParams.get('hourly')).toContain('wind_gusts_10m');
    expect(un!.orage).toEqual({ de: 14, a: 18 });
    // De 20 h à 8 h : ni la pluie de 19 h à 20 h, ni la rafale de 8 h à 9 h.
    expect(un!.nuit).toEqual({ tmin: 2, pluie: 1.5, rafales: 70, orage: false });
    // La dernière nuit est coupée : mieux vaut rien qu'une demi-nuit.
    expect([deux!.orage, deux!.nuit]).toEqual([undefined, undefined]);
    expect(aSurveiller(un!)).toEqual(['orage entre 14 h et 18 h', 'vent fort', 'fortes précipitations']);
  });
  it('ramène la nuit à l’altitude où l’on dort', async () => {
    servir();
    const m = await releverMeteo([{ d: 0, alt: 2400, position: [6, 45] }]);
    const n = meteoNuit(m, '2027-07-01', 1000, 1400)!;
    expect(n.tmin).toBeCloseTo(8.5);
    expect(risquesNuit({ ...n, tmin: -1 })).toEqual(['vent fort pour une tente', 'gel']);
    expect(meteoNuit(m, '2027-07-02', 1000, 1400)).toBeNull();
  });
});

const jour = (x: Partial<MeteoJour>): MeteoJour => ({ date: '2027-07-01', code: 1, tmin: 4, tmax: 12, pluie: 0, proba: 0, rafales: 20, ...x });
const meteo = (jours: MeteoJour[][], releveLe = 0): Meteo => ({ releveLe, points: jours.map((j, i) => ({ d: i * 5000, alt: 2500 - i * 500, position: [6, 45], jours: j })) });

it('retient le pire de l’étape, avec les températures du point haut', () => {
  const p = meteoEtape(meteo([[jour({ code: 73 })], [jour({ code: 95, tmin: 9, rafales: 80, orage: { de: 15, a: 17 } })], [jour({ code: 80, pluie: 14 })]]), '2027-07-01', 0, 10_000)!;
  expect([p.alt, p.jour]).toEqual([2500, jour({ code: 95, tmin: 4, rafales: 80, pluie: 14, orage: { de: 15, a: 17 } })]);
  // Verglas (66) avant averses (80), dont le code est pourtant plus grand.
  expect(meteoEtape(meteo([[jour({ code: 80 })], [jour({ code: 66 })]]), '2027-07-01', 0, 10_000)!.jour.code).toBe(66);
});
it('dit quand la prévision est vieille ou lointaine', () => {
  const m = meteo([], new Date(2027, 5, 28, 12).getTime());
  expect(['2027-07-01', '2027-07-02'].map((d) => peuSure(m, d))).toEqual([false, true]);
  expect([23, 30, 73].map((h) => vieille(m, m.releveLe + h * H))).toEqual([null, '30 heures', '3 jours']);
  render(<><LigneMeteo prevision={{ alt: 2000, jour: jour({}) }} incertaine /><LigneNuit nuit={{ tmin: -2, pluie: 0, rafales: 55, orage: true }} /></>);
  expect(screen.getByText(/peu sûre/)).toBeTruthy();
  expect(screen.getByText(/orage, vent fort pour une tente, gel/)).toBeTruthy();
});

const rando = (releveLe?: number): Randonnee => ({
  id: 'a', nom: 'A', creeLe: 1, ligne: [[6, 45], [6.1, 45]], profil: [{ d: 0, alt: 1000 }, { d: 7800, alt: 1500 }], pois: [], nuits: [], manques: [], cartes: false,
  ...(releveLe === undefined ? {} : { meteo: meteo([[jour({ orage: { de: 1, a: 2 }, nuit: { tmin: 1, pluie: 0, rafales: 3, orage: false } })]], releveLe) }),
});
it('garde l’orage et la nuit dans un partage', () => {
  expect(lirePartage(ecrirePartage(rando(5))).meteo).toEqual(rando(5).meteo);
});

describe('relecture en marche', () => {
  function Essai({ r, sur }: { r: Randonnee; sur: (c: Partial<Randonnee>) => void }) {
    return <p>{useMeteoFraiche(r, sur).etat || 'calme'}</p>;
  }
  it('relit une prévision de plus de trois heures, une seule fois', async () => {
    const f = servir();
    const sur = vi.fn();
    render(<Essai r={rando(Date.now() - 4 * H)} sur={sur} />);
    await vi.waitFor(() => expect(sur).toHaveBeenCalledTimes(1));
    await act(async () => window.dispatchEvent(new Event('online')));
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('laisse une prévision récente, et garde l’ancienne après un échec', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('réseau'));
    vi.stubGlobal('fetch', f);
    const sur = vi.fn();
    const { unmount } = render(<Essai r={rando(Date.now() - H)} sur={sur} />);
    expect(f).not.toHaveBeenCalled();
    unmount();
    render(<Essai r={rando(Date.now() - 4 * H)} sur={sur} />);
    expect(await screen.findByText('echec')).toBeTruthy();
    expect(sur).not.toHaveBeenCalled();
  });
});
