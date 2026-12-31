import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChercherLieu from '../src/components/ChercherLieu';
import Corbeille from '../src/components/Corbeille';
import LigneMeteo from '../src/components/LigneMeteo';
import { adapterReglages, comparerJour, direEcart } from '../src/lib/allure';
import { direCoordonnees, lireCoordonnees } from '../src/lib/coordonnees';
import * as db from '../src/lib/db';
import { distance, longueur } from '../src/lib/geo';
import { direRisques, heuresDeMarche } from '../src/lib/heures';
import { aSurveiller, meteoEtape, releverMeteo } from '../src/lib/meteo';
import { ecrirePartage, lireFiche, meteo as relireMeteo } from '../src/lib/partage';
import { aCraindre, direRiviere, gueDevant, tendance } from '../src/lib/rivieres';
import type { Entite } from '../src/lib/sources/bdtopo';
import { SansDepart, trouverBoucles, tuilesAutour } from '../src/lib/sources/boucles';
import { resumerMesures, rivieresLeLong } from '../src/lib/sources/rivieres';
import { REGLAGES_PAR_DEFAUT, type MeteoJour, type Position, type Randonnee, type Riviere } from '../src/types';

const est = (n: number, pas = 0.001): Position[] => Array.from({ length: n }, (_, i) => [6 + i * pas, 45]);
const rando = (id: string, plus: Partial<Randonnee> = {}): Randonnee => ({ id, nom: id, creeLe: 0, ligne: est(100), profil: [], pois: [], nuits: [], manques: [], ...plus });
const H = 3_600_000;
beforeEach(() => vi.stubGlobal('confirm', () => true));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('météo heure par heure', () => {
  const heures = (faire: (i: number) => number | null, n = 48) => Array.from({ length: n }, (_, i) => faire(i));
  const reponse = {
    daily: { time: ['2027-07-01', '2027-07-02'], weather_code: [61, 1], temperature_2m_max: [18, 20], temperature_2m_min: [2, 2], precipitation_sum: [3, 0], precipitation_probability_max: [80, 0], wind_gusts_10m_max: [40, 20], snowfall_sum: [2.1, 0], apparent_temperature_min: [-11, 0], uv_index_max: [8.4, 5] },
    hourly: {
      time: heures((i) => i).map((i) => new Date(Date.UTC(2027, 6, 1) + i! * H).toISOString().slice(0, 16)),
      weather_code: heures((i) => (i === 15 || i === 16 ? 61 : 1)), temperature_2m: heures((i) => i), precipitation: heures((i) => (i === 15 || i === 16 ? 1.5 : 0)),
      wind_gusts_10m: heures(() => 20), apparent_temperature: heures((i) => i - 5), snowfall: heures(() => 0), precipitation_probability: heures(() => 10), uv_index: heures(() => 4),
      freezing_level_height: heures((i) => (i === 3 ? 900 : i === 9 ? 2400 : 3100)),
    },
  };
  const lire = async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(reponse))));
    return releverMeteo([{ d: 4000, alt: 2000, position: [6, 45] }]);
  };
  // 4 km/h, sans montée : 8 km en 2 h, 2 h 30 avec les pauses.
  const plat = [{ d: 0, alt: 1000 }, { d: 8000, alt: 1000 }];
  const reglages = { ...REGLAGES_PAR_DEFAUT, vitesseKmh: 4 };

  it('place chaque heure à l’endroit où l’on sera, à son altitude', async () => {
    const h = heuresDeMarche({ profil: plat, meteo: await lire() }, reglages, '2027-07-01', 0, 8000, 13.5);
    expect(h.map((x) => x.h)).toEqual([13, 14, 15]);
    expect(h.map((x) => Math.round(x.a))).toEqual([1600, 4800, 8000]);
    // Le cumul écrit à 15 h est tombé entre 14 h et 15 h ; la température de 13 h, prise 1 000 m plus haut, gagne 6,5 °C.
    expect(h.map((x) => x.pluie)).toEqual([0, 1.5, 1.5]);
    expect(h[0]!.t).toBeCloseTo(19.5);
    expect(direRisques(h, [])).toEqual([`🌧️ Pluie de 14 h à 16 h : vous serez du km 1,6 au km 8,0, vers ${(1000).toLocaleString('fr-FR')} m.`]);
    expect(direRisques(h, [{ nom: 'Col du Vent', d: 5000 }])[0]).toContain('près de « Col du Vent »');
  });
  it('sans prévision horaire ce jour-là, ne dit rien', async () => {
    const m = await lire();
    expect(heuresDeMarche({ profil: plat, meteo: m }, reglages, '2027-07-03', 0, 8000, 8)).toEqual([]);
    expect(heuresDeMarche({ profil: plat, meteo: undefined }, reglages, '2027-07-01', 0, 8000, 8)).toEqual([]);
  });
  it('neige, froid ressenti, UV et gel en altitude, gardés sur le téléphone', async () => {
    const m = await lire();
    expect(relireMeteo(JSON.parse(JSON.stringify(m)))).toEqual(m);
    const p = meteoEtape(m, '2027-07-01', 0, 8000)!;
    expect(p.jour).toMatchObject({ neige: 2.1, ressenti: -11, uv: 8.4, zero: 2400 }); // pas les 900 m de la nuit
    expect(aSurveiller(p.jour)).toEqual(['neige, 2 cm', 'froid ressenti jusqu’à −11 °C', 'UV très forts']);
    render(<LigneMeteo prevision={p} />);
    expect(screen.getByText(/il gèle au-dessus de 2.400 m · ressenti −11 °C · UV 8/)).toBeTruthy();
  });
  it('une ancienne prévision, sans ces mesures, se lit toujours', () => {
    const j: MeteoJour = { date: '2027-07-01', code: 1, tmin: 4, tmax: 12, pluie: 0, proba: 0, rafales: 20 };
    const ancienne = { releveLe: 1, points: [{ d: 0, alt: 1000, position: [6, 45] as Position, jours: [j] }] };
    expect(relireMeteo(ancienne)).toEqual(ancienne);
    expect(aSurveiller(j)).toEqual([]);
  });
});

describe('boucles', () => {
  const allure = { vitesseKmh: 4, monteeMh: 400 };
  /** Un quadrillage de sentiers de 500 m, `cote` carrés de côté ; `nature` selon le rang. */
  const grille = (cote: number, nature: (vertical: boolean, rang: number) => string): Entite[] => {
    const [dx, dy] = [500 / 78_700, 500 / 111_195];
    const p = (i: number, j: number) => [6 + i * dx, 45 + j * dy, 1000];
    const l: Entite[] = [];
    const ajouter = (a: number[], b: number[], n: string) => l.push({ properties: { cleabs: `t${l.length}`, nature: n, importance: n.startsWith('Route') ? '5' : '6' }, geometry: { type: 'LineString', coordinates: [a, b] } });
    for (let i = -cote; i <= cote; i++) for (let j = -cote; j <= cote; j++) {
      if (i < cote) ajouter(p(i, j), p(i + 1, j), nature(false, j));
      if (j < cote) ajouter(p(i, j), p(i, j + 1), nature(true, i));
    }
    return l;
  };
  it('revient au départ, dans la durée voulue, sans repasser au même endroit', () => {
    const b = trouverBoucles(grille(8, () => 'Sentier'), [6, 45], 2, allure);
    expect(b).toHaveLength(3);
    for (const x of b) {
      expect(distance(x.ligne[0]!, x.ligne.at(-1)!)).toBeLessThan(1);
      expect(Math.abs(x.heures - 2)).toBeLessThanOrEqual(0.5);
      expect(x.repasse).toBeLessThanOrEqual(0.25);
      expect(x.metres).toBeCloseTo(longueur(x.ligne), 0);
      expect(x.altitudes).toHaveLength(x.ligne.length);
    }
  });
  it('préfère les sentiers aux routes, et évite les passages difficiles', () => {
    const mixte = grille(8, (vertical, rang) => (vertical || rang % 2 ? 'Sentier' : 'Route à 1 chaussée'));
    expect(trouverBoucles(mixte, [6, 45], 2, allure)[0]!.sentiers).toBeGreaterThan(0.75);
    const difficile = grille(8, () => 'Sentier').map((e) => ({ ...e, properties: { ...e.properties, acces_pieton: 'Passage difficile' } }));
    expect(() => trouverBoucles(difficile, [6, 45], 2, allure)).toThrow(SansDepart);
  });
  it('dit quand le départ est loin de tout chemin', () => {
    expect(() => trouverBoucles(grille(8, () => 'Sentier'), [7, 45], 2, allure)).toThrow(SansDepart);
  });
  it('lit assez de terrain autour du départ, et pas plus', () => {
    const t = tuilesAutour([6, 45], 3, allure);
    expect(t).toHaveLength(4);
    expect(distance([t[0]![0], 45], [6, 45])).toBeCloseTo(4000, -2);
  });
});

describe('coordonnées collées', () => {
  it.each([
    ['45.4, 6.8', 45.4, 6.8], ['45,4 6,8', 45.4, 6.8], ['45,4 ; 6,8', 45.4, 6.8], ['6.8, 45.4', 45.4, 6.8], ['48.36 N 3.74 O', 48.36, -3.74],
    ['45°24\'36"N 6°48\'0"E', 45.41, 6.8], ['N 45° 24.600 E 6° 48.000', 45.41, 6.8], ['45° 24,6’ N, 6° 48’ E', 45.41, 6.8],
    ['geo:45.4,6.8?z=15', 45.4, 6.8], ['https://www.google.com/maps/@45.4,6.8,15z', 45.4, 6.8], ['https://maps.google.com/?q=45.4%2C6.8', 45.4, 6.8],
    ['https://www.openstreetmap.org/?mlat=45.4&mlon=6.8#map=15/1/1', 45.4, 6.8], ['https://www.openstreetmap.org/#map=15/45.4/-6.8', 45.4, -6.8], ['-21.1, 55.5', -21.1, 55.5],
  ])('%s', (texte, lat, lon) => {
    const p = lireCoordonnees(texte)!;
    expect(p[1]).toBeCloseTo(lat);
    expect(p[0]).toBeCloseTo(lon);
  });
  it.each(['Col de la Vanoise', 'GR 107', '73150', '12 34', '95.2, 200.1', 'https://exemple.fr/45', '100 %'])('« %s » n’en est pas', (t) => expect(lireCoordonnees(t)).toBeNull());
  it('se redisent en français', () => expect(direCoordonnees([-3.74, 48.36])).toBe('48,36000 N, 3,74000 O'));
  it('sans réseau, les lieux de la rando se trouvent quand même', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('hors ligne'))));
    const surChoix = vi.fn();
    render(<ChercherLieu surChoix={surChoix} connus={[{ nom: 'Refuge de l’Étoile', detail: 'km 3', position: [6, 45] }]} />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'etoile' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aller' }));
    fireEvent.click(await screen.findByRole('button', { name: /Refuge de l’Étoile/ }));
    expect(surChoix).toHaveBeenCalledWith([6, 45], 'Refuge de l’Étoile');
  });
});

describe('rivières', () => {
  const T = Date.parse('2026-12-31T00:00:00Z');
  const mesures = (valeur: (h: number) => number, n = 29 * 24) => Array.from({ length: n }, (_, h) => ({ date_obs: new Date(T - h * H).toISOString(), resultat_obs: valeur(h) }));
  const r = (x: Partial<Riviere>): Riviere => ({ id: 'a', nom: 'L’Arc', cours: 'L’Arc', grandeur: 'debit', position: [6, 45], d: 0, ecart: 500, le: T, valeur: 2000, hier: 1000, habituel: 900, ...x });
  it('remet les mesures en ordre et compare à la veille et au mois', () => {
    const melangees = mesures((h) => (h === 0 ? 3000 : h === 24 ? 1500 : 1000)).reverse();
    [melangees[3], melangees[600]] = [melangees[600]!, melangees[3]!];
    expect(resumerMesures(melangees, T + H)).toEqual({ le: T, valeur: 3000, hier: 1500, habituel: 1000 });
  });
  it('une station muette depuis un jour ne compte pas ; peu de mesures ne disent pas l’habitude', () => {
    expect(resumerMesures(mesures(() => 1), T + 25 * H)).toBeNull();
    expect(resumerMesures([], T)).toBeNull();
    expect(resumerMesures(mesures(() => 1, 5), T)).toEqual({ le: T, valeur: 1, hier: null, habituel: null });
  });
  it('dit ce que fait l’eau', () => {
    expect(direRiviere(r({}))).toBe('2,0 m³/s, monte, + 100 % en 24 h, nettement plus que d’habitude ce mois-ci');
    expect(direRiviere(r({ grandeur: 'hauteur', valeur: 650, hier: 800, habituel: 700 }))).toBe('0,65 m à l’échelle, baisse, − 15 cm en 24 h');
    expect([tendance(r({ hier: null })), tendance(r({ hier: 0 })), tendance(r({ hier: 1900 }))]).toEqual([null, null, 'stable']);
    expect([aCraindre(r({ hier: 1900 })), aCraindre(r({ hier: 1900, habituel: 1800 }))]).toEqual([true, false]);
  });
  it('prend la station la plus proche du prochain gué', () => {
    const gue = (de: number) => ({ type: 'gue' as const, de, a: de, position: [6, 45] as Position });
    const riv = { luLe: T, stations: [r({ id: 'loin', d: 0 }), r({ id: 'pres', d: 9000 })] };
    const difficulte = { passages: [gue(1000), gue(8000)], metres: [0, 0, 0, 0, 0, 0] };
    expect(gueDevant(riv, difficulte, 4000, 5000)).toMatchObject({ de: 8000, station: { id: 'pres' } });
    expect(gueDevant(riv, difficulte, 9000, 5000)).toBeNull();
  });
  it('lit la hauteur quand le débit manque ; une panne n’est pas « aucune rivière »', async () => {
    const station = { code_station: 'W1', libelle_station: 'L’Arc à Bessans - DREAL', libelle_cours_eau: 'L’Arc', longitude_station: 6.05, latitude_station: 45.01 };
    let panne = false;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('stations')) return Response.json({ data: [station, { ...station, code_station: 'W2', latitude_station: 46 }] });
      if (panne) return new Response('', { status: 404 });
      return Response.json({ data: url.includes('=Q') ? [] : [{ date_obs: new Date().toISOString(), resultat_obs: 825 }] });
    }));
    const lu = await rivieresLeLong(est(100));
    expect(lu.stations).toMatchObject([{ id: 'W1', nom: 'L’Arc à Bessans', grandeur: 'hauteur', valeur: 825 }]);
    const fiche = rando('r', { rivieres: lu });
    expect(lireFiche(JSON.parse(JSON.stringify(fiche)), 'r').rivieres).toEqual(lu);
    expect(ecrirePartage(fiche)).not.toContain('W1');
    panne = true;
    await expect(rivieresLeLong(est(100))).rejects.toThrow();
  });
});

describe('prévu et réalisé', () => {
  const profil = [{ d: 0, alt: 1000 }, { d: 10_000, alt: 1000 }];
  const reglages = { ...REGLAGES_PAR_DEFAUT, vitesseKmh: 4 };
  /** 5 km/h, un point tous les 50 m, une demi-heure d'arrêt au milieu. */
  const points = Array.from({ length: 101 }, (_, i): db.PointJournal => ({ rando: 'r', date: i * 36_000 + (i > 50 ? H / 2 : 0), position: [6, 45], precision: 5, d: i * 50 }));
  it('sépare la marche et les pauses', () => {
    const j = comparerJour(points, profil, reglages)!;
    expect(j.facteur).toBeCloseTo(0.8, 1);
    expect(j.pauses).toBeCloseTo(0.51, 2);
    expect(direEcart(j)).toMatch(/^Sur 5,0 km du tracé : prévu 1 h 1\d, marché 0 h 59 \(20 % de moins\), et 0 h 31 de pauses\.$/);
    expect(adapterReglages(reglages, j.facteur).vitesseKmh).toBeCloseTo(5);
  });
  it('l’appli fermée n’est pas une pause ; trop peu de marche ne dit rien', () => {
    const coupe = points.map((p, i) => (i > 50 ? { ...p, d: p.d! + 1000 } : p));
    expect(comparerJour(coupe, profil, reglages)!.pauses).toBe(0);
    expect(comparerJour(points.slice(0, 20), profil, reglages)).toBeNull();
  });
});

describe('corbeille', () => {
  const poser = async (id: string) => {
    await db.enregistrerRandonnee(rando(id, { cartes: true }));
    await db.ajouterAuJournal({ rando: id, date: 1, position: [6, 45], precision: 5 });
    await db.enregistrerPhoto({ id: `p-${id}`, rando: id, date: 1, legende: '', image: new Blob(['x']) });
  };
  const reste = async (id: string) => [(await db.lireJournal(id)).length, (await db.listerPhotos(id)).length];
  beforeEach(async () => {
    for (const r of await db.lireCorbeille()) await db.effacerDeLaCorbeille(r.rando.id);
    for (const r of await db.listerRandonnees()) await db.supprimerRandonnee(r.id);
  });
  it('garde la trace et les photos, et rend la rando sans ses cartes', async () => {
    await poser('a');
    await db.mettreALaCorbeille('a');
    expect(await db.listerRandonnees()).toEqual([]);
    expect(await reste('a')).toEqual([1, 1]);
    await db.sortirDeLaCorbeille('a');
    expect((await db.listerRandonnees()).map((r) => [r.id, r.cartes])).toEqual([['a', undefined]]);
    expect(await db.lireCorbeille()).toEqual([]);
  });
  it('s’efface après un mois, pas avant', async () => {
    await poser('a');
    await db.mettreALaCorbeille('a');
    await db.viderVieilleCorbeille(Date.now() + 29 * 24 * H);
    expect(await reste('a')).toEqual([1, 1]);
    await db.viderVieilleCorbeille(Date.now() + 31 * 24 * H);
    expect([await reste('a'), await db.lireCorbeille()]).toEqual([[0, 0], []]);
  });
  it('n’efface pas la trace d’une rando revenue par une sauvegarde', async () => {
    await poser('a');
    await db.mettreALaCorbeille('a');
    await db.completer([{ rando: rando('a', { nom: 'revenue' }), journal: [] }], {});
    await db.effacerDeLaCorbeille('a');
    expect([await reste('a'), (await db.lireRandonnee('a'))!.nom]).toEqual([[1, 1], 'revenue']);
  });
  it('« Annuler » s’offre juste après', async () => {
    await poser('Tour');
    await db.mettreALaCorbeille('Tour');
    const surChangement = vi.fn(async () => {});
    render(<Corbeille randos={[]} surChangement={surChangement} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(surChangement).toHaveBeenCalled());
    expect(await db.lireRandonnee('Tour')).toBeTruthy();
  });
});
