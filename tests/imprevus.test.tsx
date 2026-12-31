// Préparer les imprévus : contournement, plan B, passages isolés, routes, névés, argent, cartes à libérer, altitude douteuse.
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Changements from '../src/components/Changements';
import LibererPlace from '../src/components/LibererPlace';
import { annoncesPrevues } from '../src/lib/annonces';
import { tuilesAutour, tuilesPour } from '../src/lib/cartes';
import { comparer, photographier } from '../src/lib/changements';
import * as db from '../src/lib/db';
import { endroitsDegages } from '../src/lib/degage';
import { etapesTropDures, resumerPasse } from '../src/lib/effort';
import { derniereOccasion, especes } from '../src/lib/especes';
import { etapesDe } from '../src/lib/etapes';
import { estFinie } from '../src/lib/finies';
import { distance, longueur } from '../src/lib/geo';
import { altitudeDouteuse } from '../src/lib/gps';
import { nevesProbables } from '../src/lib/neves';
import { lireFiche } from '../src/lib/partage';
import { replisEtape } from '../src/lib/planB';
import { sansSortie } from '../src/lib/sansSortie';
import type { Entite } from '../src/lib/sources/bdtopo';
import { appliquerDetour, trouverDetour } from '../src/lib/sources/contourner';
import { trierSentiers } from '../src/lib/sources/sentiers';
import { trierServices } from '../src/lib/sources/services';
import { lirePeriode, trierHiver, trierRoutes } from '../src/lib/sources/voirie';
import { vigilances } from '../src/lib/vigilance';
import { REGLAGES_PAR_DEFAUT, type MeteoJour, type Position, type Randonnee, type Service } from '../src/types';

vi.mock('../src/lib/ensoleillement', async (original) => ({ ...(await original<object>()), horizon: (_: unknown, [x]: Position) => (x > 6.02 ? 0 : 20) }));

const est = (n: number, y = 45): Position[] => Array.from({ length: n }, (_, i) => [6 + i * 0.001, y]);
const rando = (plus: Partial<Randonnee> = {}): Randonnee => ({ id: 'r', nom: 'Essai', creeLe: 0, ligne: est(100), profil: [{ d: 0, alt: 1000 }, { d: 7800, alt: 1000 }], pois: [], nuits: [], manques: [], depart: '2027-06-10', ...plus });
const allure = { vitesseKmh: 4, monteeMh: 400 };
afterEach(cleanup);

describe('autre chemin', () => {
  let n = 0;
  const chemin = (points: Position[], alt = 1000): Entite => ({ properties: { cleabs: `t${n++}`, nature: 'Sentier', importance: '6' }, geometry: { type: 'LineString', coordinates: points.map(([x, y]) => [x, y, alt]) as unknown as Position[] } }) as unknown as Entite;
  const nord = 45.005;
  /** Le parcours passe tout droit ; un sentier le double par le nord, entre 6,02 et 6,06. */
  const reseau = (alt = 1000, altNord = 1000) => [
    chemin([[6, 45], [6.02, 45]], alt), chemin([[6.02, 45], [6.04, 45]], alt), chemin([[6.04, 45], [6.06, 45]], alt), chemin([[6.06, 45], [6.099, 45]], alt),
    chemin([[6.02, 45], [6.02, nord], [6.06, nord], [6.06, 45]], altNord),
  ];
  const r = rando();
  const milieu = distance([6, 45], [6.03, 45]);

  it('quitte le parcours juste avant le passage, et le rejoint juste après', () => {
    const d = trouverDetour(reseau(), r.ligne, r.profil, { de: milieu, a: milieu + 100, mode: 'eviter' }, allure)!;
    expect([d.de / 78.6, d.a / 78.6].map(Math.round)).toEqual([20, 60]);
    expect(d.metres - d.avant.metres).toBeGreaterThan(1000);
    const neuve = appliquerDetour(r.ligne, d);
    expect([neuve[0], neuve.at(-1)]).toEqual([r.ligne[0], r.ligne.at(-1)]);
    expect(longueur(neuve) - longueur(r.ligne)).toBeCloseTo(d.metres - d.avant.metres, -2);
    expect(neuve.some(([x, y]) => x > 6.025 && x < 6.055 && y < 45.001)).toBe(false);
  });
  it('dit quand aucun chemin ne contourne', () => {
    expect(trouverDetour(reseau().slice(0, 4), r.ligne, r.profil, { de: milieu, a: milieu + 100, mode: 'eviter' }, allure)).toBeNull();
  });
  it('par le bas : seulement si c’est nettement plus bas', () => {
    const haut = [{ d: 0, alt: 1000 }, { d: 1572, alt: 1000 }, { d: 3100, alt: 1900 }, { d: 4700, alt: 1000 }, { d: 7780, alt: 1000 }];
    const pentu = reseau().map((e, i) => (i === 1 || i === 2 ? chemin(i === 1 ? [[6.02, 45], [6.04, 45]] : [[6.04, 45], [6.06, 45]], 1900) : e));
    const d = trouverDetour(pentu, r.ligne, haut, { de: 0, a: longueur(r.ligne), mode: 'bas' }, allure)!;
    expect([d.haut, d.avant.haut]).toEqual([1000, 1900]);
    expect(trouverDetour(reseau(), r.ligne, r.profil, { de: 0, a: longueur(r.ligne), mode: 'bas' }, allure)).toBeNull();
  });
});

it('plans B : abri en chemin et route la plus vite atteinte, jamais aux deux bouts', () => {
  const abri = (id: string, d: number) => ({ id, nom: id, type: 'refuge' as const, detail: 'refuge', position: [6, 45] as Position, d, ecart: 0 });
  const sortie = (d: number, metres: number) => ({ id: `${d}`, d, route: 'D1', metres, plus: 0, moins: 0, trace: [] });
  const r = rando({ pois: [abri('Milieu', 4000), abri('Presque', 7000)], sorties: [sortie(500, 10), sortie(3000, 2000), sortie(4000, 900)] });
  const { court, route, bas } = replisEtape(r, etapesDe(r, REGLAGES_PAR_DEFAUT)[0]!, REGLAGES_PAR_DEFAUT);
  expect([court?.poi.id, route?.sortie.d, bas]).toEqual(['Milieu', 4000, undefined]);
});

it('loin de toute route : au-delà de 2 h, en montée comme en descente', () => {
  const plat = [{ d: 0, alt: 1000 }, { d: 24_000, alt: 1000 }];
  const [x, ...reste] = sansSortie([], plat, 24_000, allure);
  expect(reste).toEqual([]);
  expect([x!.de, x!.a, Math.round(x!.pire)]).toEqual([8250, 15_750, 3]);
  const sortie = { id: 's', d: 12_000, route: 'D1', metres: 1000, plus: 0, moins: 0, trace: [] };
  expect(sansSortie([sortie], plat, 24_000, allure)).toEqual([]);
});

describe('routes', () => {
  it('lit les fermetures d’hiver, et laisse les péages d’été', () => {
    expect(lirePeriode('[{"cycle": "Hiver"}]')).toBe('l’hiver');
    expect(lirePeriode('[{"cycle": "Hiver-Printemps", "periode": "M12D15-M6D30"}]')).toBe('du 15 décembre au 30 juin');
    expect(lirePeriode('[{"fin": "M3", "debut": "M12", "periode": "hiver", "restriction": "fermeture"}]')).toBe('de décembre à mars');
    expect(lirePeriode('[{"cycle": "été", "restriction": "péage"}]')).toBeNull();
    expect(lirePeriode(null)).toBeNull();
    expect(lirePeriode('{')).toBeNull();
  });
  const route = (properties: object, points: Position[]) => ({ properties, geometry: { type: 'LineString', coordinates: points } }) as unknown as Entite;
  it('ne retient que la route suivie, pas celle que l’on croise ni celle d’à côté', () => {
    const l = est(100);
    const v = trierRoutes([
      route({ cpx_numero: 'D902' }, [[6.01, 45], [6.03, 45]]), route({ cpx_numero: 'D1' }, [[6.05, 44.99], [6.05, 45.01]]),
      route({ cpx_numero: 'D2' }, [[6.06, 45.0003], [6.09, 45.0003]]), route({ acces_pieton: 'Restreint aux ayants droit' }, [[6.07, 45], [6.08, 45]]),
    ], l);
    expect(v.routes.map((r) => r.nom)).toEqual(['D902']);
    expect(v.routes[0]!.a - v.routes[0]!.de).toBeGreaterThan(1400);
    expect(v.prives).toHaveLength(1);
  });
  it('garde la route d’accès la plus proche, une fois par numéro', () => {
    const h = '[{"cycle": "Hiver"}]';
    const l = trierHiver([route({ cpx_numero: 'D902', periode_de_fermeture: h }, [[6.05, 45]]), route({ cpx_numero: 'D902', periode_de_fermeture: h }, [[6.01, 45]]), route({ cpx_numero: 'D9', periode_de_fermeture: h }, [[7, 45]])], [6, 45], 'depart');
    expect(l.map((x) => [x.nom, Math.round(x.vol / 100)])).toEqual([['D902', 8]]);
  });
  it('prévient de la fermeture en saison froide, pas en août', () => {
    const voirie = { routes: [{ de: 7000, a: 7700, nom: 'D902' }], prives: [], hiver: [{ bout: 'depart' as const, nom: 'D902', periode: 'l’hiver', vol: 200, position: [6, 45] as Position }] };
    const voir = (depart: string, plus: Partial<Randonnee> = {}) => {
      const r = rando({ depart, voirie, ...plus });
      return vigilances(r, etapesDe(r, REGLAGES_PAR_DEFAUT), REGLAGES_PAR_DEFAUT);
    };
    expect(voir('2027-01-10').map((v) => v.id)).toEqual(['routes', 'hiver']);
    expect(voir('2027-08-10').map((v) => v.id)).toEqual(['routes']);
    expect(voir('2027-08-10')[0]!.lignes[0]).not.toContain('de nuit');
    expect(voir('2027-08-10', { heureDepart: '20:30' })[0]!.lignes[0]).toContain('de nuit');
  });
});

it('sentier interdit ou en travaux, sans se tromper sur les voies permises à pied', () => {
  const l = est(40);
  const e = (tags: Record<string, string>) => [{ type: 'way' as const, id: 1, tags, geometry: l.map(([lon, lat]) => ({ lon, lat })) }];
  const types = (tags: Record<string, string>) => trierSentiers(e(tags) as never, l).passages.map((p) => p.type);
  expect(types({ highway: 'path', access: 'no' })).toEqual(['ferme']);
  expect(types({ highway: 'path', foot: 'no' })).toEqual(['ferme']);
  expect(types({ highway: 'construction', construction: 'path' })).toEqual(['ferme']);
  expect(types({ highway: 'path', access: 'no', foot: 'yes' })).toEqual([]);
  expect(types({ highway: 'track', access: 'private' })).toEqual([]);
});

it('névés : au printemps, haut et au nord seulement', () => {
  const p = (versant: number, type: 'sur' | 'dessous' = 'sur') => ({ type, de: 1000, a: 1200, degres: 35, versant });
  const r = (l: ReturnType<typeof p>[], alt = 2400) => rando({ profil: [{ d: 0, alt }, { d: 7800, alt }], pentes: { passages: l, couverture: 1 } });
  expect(nevesProbables(r([p(10), p(180), p(350), p(10, 'dessous')]), '2027-06-10')).toHaveLength(2);
  expect(nevesProbables(r([p(10)], 1500), '2027-06-10')).toEqual([]);
  expect(nevesProbables(r([p(10)]), '2027-09-10')).toEqual([]);
  expect(nevesProbables({ ...r([p(10)]), ligne: [[55.5, -21], [55.6, -21]] }, '2027-06-10')).toEqual([]);
});

it('étape trop dure : jugée sur trois vraies journées au moins', () => {
  const j = (metres: number, plus: number) => ({ metres, plus }) as never;
  const e = (metres: number, plus: number) => ({ repos: false, temps: { metres, plus } }) as never;
  expect(resumerPasse([j(10_000, 500), j(12_000, 800), j(500, 0)])).toBeNull();
  const passe = resumerPasse([j(10_000, 500), j(12_000, 800), j(8000, 300)]);
  expect(etapesTropDures([e(12_000, 900), e(15_000, 1500)], passe)).toHaveLength(1);
});

describe('argent et pharmacie', () => {
  const s = (type: Service['type'], d: number): Service => ({ id: `${type}${d}`, type, nom: `${type} ${d}`, position: [6, 45], d, ecart: 0 });
  it('compte les nuits à payer d’un distributeur au suivant, carte et déjà payées exclues', () => {
    const nuit = (id: string, d: number) => ({ id, nom: id, type: 'refuge' as const, detail: 'camping', position: [6, 45] as Position, d, ecart: 0 });
    const r = rando({
      pois: [nuit('a', 1000), nuit('b', 3000), nuit('c', 5000), nuit('d', 6000), nuit('e', 7000)], nuits: ['a', 'b', 'c', 'd', 'e'], services: [s('distributeur', 2000)],
      reservations: [{ nuit: 'a', etat: 'reserve', prix: 50 }, { nuit: 'b', etat: 'paye', prix: 60 }, { nuit: 'c', etat: 'reserve', prix: 55 }, { nuit: 'd', etat: 'reserve', prix: 70, carte: true }],
    });
    expect(especes(r, REGLAGES_PAR_DEFAUT).map((t) => [t.ou?.d, t.prix, t.sansPrix])).toEqual([[undefined, 50, []], [2000, 55, ['e']]]);
    expect(lireFiche(JSON.parse(JSON.stringify(r)) as never, 'r').reservations?.find((x) => x.nuit === 'd')?.carte).toBe(true);
  });
  it('nomme le dernier avant le plus long trajet sans', () => {
    const l = [s('pharmacie', 2000), s('pharmacie', 5000), s('distributeur', 9000)];
    expect(derniereOccasion(l, 'pharmacie', 30_000)).toMatchObject({ lieu: { d: 5000 }, puis: 25_000 });
    expect(derniereOccasion(l, 'pharmacie', 15_000)).toBeNull();
    expect(derniereOccasion([], 'pharmacie', 20_000)).toEqual({ puis: 20_000 });
    expect(derniereOccasion(undefined, 'pharmacie', 20_000)).toBeNull();
  });
  it('une banque sans distributeur connu ne compte pas', () => {
    const e = (id: number, tags: Record<string, string>) => ({ type: 'node' as const, id, lon: 6.01, lat: 45, tags });
    expect(trierServices([e(1, { amenity: 'bank', name: 'Banque' }), e(2, { amenity: 'bank', atm: 'yes', name: 'Crédit' }), e(3, { amenity: 'pharmacy' }), e(4, { amenity: 'atm', access: 'private' })] as never, est(40)).map((x) => x.nom)).toEqual(['Crédit', 'Pharmacie']);
  });
});

describe('ce qui a changé', () => {
  const jour = (plus: Partial<MeteoJour> = {}): MeteoJour => ({ date: '2027-06-10', code: 1, tmin: 8, tmax: 18, pluie: 0, proba: 0, rafales: 10, ...plus });
  const avec = (id: string, j: MeteoJour) => rando({ id, meteo: { releveLe: 0, points: [{ d: 0, alt: 1000, position: [6, 45], jours: [j] }] } });
  const photo = (j: MeteoJour) => {
    const r = avec('r', j);
    return photographier(r, etapesDe(r, REGLAGES_PAR_DEFAUT), [], '2027-06-01', 0);
  };
  it('dit l’orage annoncé, pas un degré de plus', () => {
    expect(comparer(photo(jour()), photo(jour({ tmax: 19 })))).toEqual([]);
    const [c] = comparer(photo(jour()), photo(jour({ code: 95 })));
    expect(c).toMatchObject({ avant: 'pas de pluie notable' });
    expect(c!.apres).toMatch(/orage/i);
  });
  it('se montre jusqu’à ce qu’on l’ait vu', async () => {
    const vue = (j: MeteoJour) => {
      const r = avec('vu', { ...j, date: '2099-06-10' });
      return render(<Changements rando={{ ...r, depart: '2099-06-10' }} etapes={etapesDe({ ...r, depart: '2099-06-10' }, REGLAGES_PAR_DEFAUT)} />);
    };
    vue(jour());
    await waitFor(async () => expect(await db.lireValeur('controle:vu')).toBeTruthy());
    cleanup();
    vue(jour({ code: 95 }));
    fireEvent.click(await screen.findByRole('button', { name: 'C’est vu' }));
    expect(screen.queryByText(/Changé depuis/)).toBeNull();
  });
});

it('dernière eau : annoncée un kilomètre avant, avec ce qu’il faut remplir', () => {
  const eau = { id: 'e', nom: 'Source', type: 'eau' as const, detail: '', position: [6, 45] as Position, d: 1500, ecart: 0 };
  const dits = annoncesPrevues(rando({ pois: [eau] }), longueur(est(300)), REGLAGES_PAR_DEFAUT).filter((a) => a.id.startsWith('eau-'));
  expect(dits).toHaveLength(2);
  expect(dits[0]!.texte).toMatch(/^Dernière eau dans .*Source\. Ensuite, plus rien pendant .* remplissez/);
});

it('altitude GPS : l’écart ordinaire d’Android n’alarme pas', () => {
  expect(altitudeDouteuse({ altitude: 2050, precisionAlt: 5 }, 2000)).toBe(false);
  expect(altitudeDouteuse({ altitude: 2200, precisionAlt: 5 }, 2000)).toBe(true);
  expect(altitudeDouteuse({ altitude: 1900, precisionAlt: 5 }, 2000)).toBe(true);
  expect(altitudeDouteuse({ altitude: 2200, precisionAlt: 100 }, 2000)).toBe(false);
  expect(altitudeDouteuse({}, 2000)).toBe(false);
});

it('où capter : le parcours dégagé le plus proche, pas ici', () => {
  const r = rando();
  const { ici, mieux } = endroitsDegages({} as never, r.ligne, r.profil, 800, allure);
  expect(ici).toBe(0);
  expect(mieux[0]).toMatchObject({ sens: 'avant', ouvert: 1 });
  expect(mieux[0]!.d).toBeLessThan(1900);
});

it('cartes autour : les sorties, sans ce que le parcours a déjà', () => {
  const r = rando({ sorties: [{ id: 's', d: 3000, route: 'D1', metres: 4000, plus: 0, moins: 0, trace: [[6.04, 45], [6.04, 45.04]] }] });
  const { tuiles } = tuilesAutour(r);
  const deja = new Set(tuilesPour(r.ligne).tuiles.map((t) => `${t.z}/${t.x}/${t.y}`));
  expect(tuiles.length).toBeGreaterThan(5);
  expect(tuiles.some((t) => deja.has(`${t.z}/${t.x}/${t.y}`))).toBe(false);
  expect(tuilesAutour(rando()).tuiles).toEqual([]);
});

describe('place des cartes', () => {
  it('finie : quelques jours après l’arrivée, ou étiquetée « Faite »', () => {
    expect(estFinie(rando(), REGLAGES_PAR_DEFAUT, '2027-06-12')).toBe(false);
    expect(estFinie(rando(), REGLAGES_PAR_DEFAUT, '2027-06-20')).toBe(true);
    expect(estFinie(rando({ depart: '2099-01-01', etiquettes: ['Faite'] }), REGLAGES_PAR_DEFAUT, '2027-06-20')).toBe(true);
  });
  it('retire les images de la rando et de ses calques, garde la rando', async () => {
    const vieille = rando({ id: 'vieille', nom: 'Vieux tour', depart: '2020-06-10', cartes: true });
    await db.enregistrerRandonnee(vieille);
    await db.associerTuiles('vieille', Array.from({ length: 400 }, (_, i) => `v${i}`));
    await db.associerTuiles('vieille:pentes', ['p1']);
    await db.associerTuiles('autre', ['v0']);
    render(<LibererPlace randos={[vieille]} reglages={REGLAGES_PAR_DEFAUT} surChangement={() => Promise.resolve()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer les cartes de Vieux tour' }));
    await screen.findByText('✓ Cartes retirées.');
    expect([await db.compterTuiles('vieille'), await db.compterTuiles('autre')]).toEqual([0, 1]);
    expect((await db.listerRandonnees()).find((r) => r.id === 'vieille')).toMatchObject({ nom: 'Vieux tour' });
  });
});
