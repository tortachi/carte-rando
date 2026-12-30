import { describe, expect, it } from 'vitest';
import type { Suivi } from '../src/hooks/useSuivi';
import { adapterReglages, allureReelle } from '../src/lib/allure';
import type { PointJournal } from '../src/lib/db';
import { extraireProfil } from '../src/lib/elevation';
import { texteSuivi } from '../src/lib/etat';
import { couperTrace, ecrireGpx, nomFichier } from '../src/lib/gpx';
import { ecrirePartage, lirePartage } from '../src/lib/partage';
import { enGrandeBretagne, fuseauDe, sms114Possible } from '../src/lib/territoires';
import { lienSms, localiser, messageSecours, replis } from '../src/lib/secours';
import { departLimite, soleil } from '../src/lib/temps';
import { REGLAGES_PAR_DEFAUT, type PoiSurTrace, type Randonnee } from '../src/types';

const refuge = (nom: string, d: number, type: 'refuge' | 'eau' = 'refuge'): PoiSurTrace => ({ id: nom, nom, type, detail: '', position: [6.9, 45.4], d, ecart: 0 });

describe('repli', () => {
  const montee = [{ d: 0, alt: 1000 }, { d: 6000, alt: 2200 }];
  it('préfère redescendre quand continuer monte trop', () => {
    const [premier, second] = replis([refuge('Bas', 0), refuge('Haut', 6000)], montee, 3000, 6000, REGLAGES_PAR_DEFAUT);
    expect([premier!.nom, premier!.sens, premier!.plus, premier!.moins]).toEqual(['Bas', 'arriere', 0, 600]);
    expect(premier!.heures).toBeCloseTo(1.2); // 600 m à descendre, à 500 m par heure
    expect([second!.nom, second!.heures]).toEqual(['Haut', 2.5]);
  });
  it('à défaut d’abri, propose le départ et l’arrivée, jamais un point d’eau', () => {
    expect(replis([refuge('Source', 500, 'eau')], [], 1000, 9000, REGLAGES_PAR_DEFAUT).map((r) => r.nom)).toEqual(['Départ', 'Arrivée']);
  });
});

describe('position donnée aux secours', () => {
  const r = { ligne: [[6, 45], [6.1, 45]] as [number, number][], profil: [{ d: 0, alt: 1000 }, { d: 7850, alt: 2000 }] };
  const maintenant = 1_000 * 3_600_000;
  const releve = (position: [number, number], minutes: number) => ({ position, precision: 8.4, date: 0, recu: maintenant - minutes * 60_000 });
  const point = (heures: number): PointJournal => ({ rando: 'r', date: maintenant - heures * 3_600_000, position: [6.05, 45], precision: 6, d: 3925 });
  const dire = (suivi: Parameters<typeof localiser>[1], dernier?: PointJournal) => {
    const l = localiser(r, suivi, dernier, maintenant);
    return { ...l, message: messageSecours(l, 'Tour') };
  };

  it('ne donne jamais le départ pour la position', () => {
    const l = dire({ releve: null, d: 0 });
    expect(l).toMatchObject({ origine: 'inconnue', altitude: null });
    expect(l.d).toBeUndefined();
    expect(l.message).toContain('Je ne connais pas ma position. Départ de mon parcours : 45.00000, 6.00000');
    // Une trace d'une autre marche ne dit rien d'aujourd'hui.
    expect(dire({ releve: null, d: 0 }, point(72)).origine).toBe('inconnue');
  });
  it('dit l’âge et l’origine de la position', () => {
    expect(dire({ releve: releve([6.05, 45], 1), d: 3900 })).toMatchObject({ origine: 'gps', message: expect.stringMatching(/Position GPS à 8 m près.*45\.00000, 6\.05000\nAltitude : environ 1497 m/) });
    expect(dire({ releve: releve([6.05, 45], 40), d: 3900 }).message).toContain('Dernière position GPS connue');
    expect(dire({ releve: null, d: 3900 }, point(2))).toMatchObject({ origine: 'ancienne', d: 3925 });
    const touche = (position: [number, number], minutes: number) => ({ position, date: maintenant - minutes * 60_000 });
    expect(dire({ releve: null, d: 3900, touche: touche([6.05, 45], 1) }, point(2)).message).toMatch(/indiquée à la main sur la carte, sans GPS, le .*45\.00000, 6\.05000/);
    // Hors du tracé : l'endroit touché, pas le point du tracé le plus proche.
    expect(dire({ releve: null, d: 100, touche: touche([6.05, 45.018], 1) })).toMatchObject({ position: [6.05, 45.018], altitude: null, ecart: expect.closeTo(2000, -2), message: expect.stringContaining('45.01800, 6.05000') });
    // Une mesure toute récente, ou plus récente que le toucher, passe devant.
    expect(dire({ releve: null, d: 100, touche: touche([6.01, 45], 1) }, point(0.05)).origine).toBe('gps');
    expect(dire({ releve: null, d: 100, touche: touche([6.01, 45], 180) }, point(2)).origine).toBe('ancienne');
    expect(dire({ releve: null, d: 3900 }).message).toContain('incertaine');
  });
  it('loin du tracé, part du point le plus proche et tait l’altitude', () => {
    const l = dire({ releve: releve([6.08, 45.03], 0), d: 100 });
    expect(l.altitude).toBeNull();
    expect(l.d).toBeCloseTo(6290, -2);
    expect(l.ecart).toBeGreaterThan(3000);
  });
  it('ne met le lien de carte que pour un proche', () => {
    const l = localiser(r, { releve: releve([6.05, 45], 1), d: 3900 }, undefined, maintenant);
    expect([messageSecours(l, 'T').includes('http'), messageSecours(l, 'T', true).includes('?q=45.00000,6.05000')]).toEqual([false, true]);
    expect(lienSms('114', 'a b&c')).toBe('sms:114?&body=a%20b%26c');
  });
  it('ne propose le SMS au 114 que là où il existe', () => {
    expect([[5.7, 45.2], [55.5, -21.1], [166.4, -22.2], [-6.2, 57.3]].map((p) => sms114Possible(p as [number, number]))).toEqual([true, true, false, false]);
    expect([[-6.2, 57.3], [-9, 53], [5.7, 45.2]].map((p) => enGrandeBretagne(p as [number, number]))).toEqual([true, false, false]);
    // Voisins de la France : Cornouailles (jusqu'à Land's End), Dartmoor, Aoste, Zermatt, Bilbao.
    const voisins: [number, number][] = [[-4.9, 50.3], [-5.7, 50.07], [-3.9, 50.6], [7.32, 45.74], [7.75, 46.02], [-2.9, 43.2]];
    expect(voisins.map(sms114Possible)).toEqual([false, false, false, false, false, false]);
    expect(voisins.map(enGrandeBretagne)).toEqual([true, true, true, false, false, false]);
    expect(voisins.map(fuseauDe)).toEqual(['Europe/London', 'Europe/London', 'Europe/London', 'Europe/Paris', 'Europe/Paris', 'Europe/Paris']);
    // Frontières, caps et îles de France.
    const france: [number, number][] = [[6.865, 45.833], [7.13, 44.12], [-0.14, 42.77], [1.73, 42.5], [8.23, 48.97], [2.54, 51.08], [-5.1, 48.46], [-2.35, 46.71], [9.2, 41.37], [9.45, 42.95], [7.5, 43.78], [-1.78, 43.37], [3.17, 42.43], [6.4, 43.0], [6.2, 43.0], [-3.01, 48.85], [-4.85, 48.04], [-2.87, 47.34], [1.6, 50.87], [-1.94, 49.72]];
    expect(france.filter((p) => !sms114Possible(p) || enGrandeBretagne(p) || fuseauDe(p) !== 'Europe/Paris')).toEqual([]);
  });
});

describe('allure réelle', () => {
  const marche = (de: number, a: number, debut: number, kmh: number): PointJournal[] =>
    Array.from({ length: Math.floor((a - de) / 20) + 1 }, (_, i) => ({ rando: 'r', date: debut + (i * 20 * 3600) / kmh, d: de + i * 20, position: [0, 0], precision: 5 }));
  it('mesure la lenteur sans compter la pause', () => {
    const matin = marche(0, 1000, 0, 2);
    const apres = marche(1000, 2000, matin.at(-1)!.date + 3_600_000, 2);
    expect(allureReelle([...matin, ...apres], [], REGLAGES_PAR_DEFAUT)!.facteur).toBeCloseTo(1.5, 2);
  });
  it('ne compte pas un trajet fait sans GPS, qui rendrait trop optimiste', () => {
    const a = marche(0, 1000, 0, 3);
    const b = marche(8000, 9000, a.at(-1)!.date + 60_000, 3);
    expect(allureReelle([...a, ...b], [], REGLAGES_PAR_DEFAUT)!.facteur).toBeCloseTo(1, 2);
  });
  it('se tait quand on a trop peu marché', () => {
    expect(allureReelle(marche(0, 500, 0, 3), [], REGLAGES_PAR_DEFAUT)).toBeNull();
  });
  it('corrige les réglages sans sortir des limites', () => {
    expect(adapterReglages(REGLAGES_PAR_DEFAUT, 1.25)).toMatchObject({ vitesseKmh: 2.4, monteeMh: 320 });
    expect(adapterReglages(REGLAGES_PAR_DEFAUT, 3).vitesseKmh).toBe(1);
  });
});

describe('état du suivi', () => {
  const suivi = { actif: true, hors: false, ecart: 4, message: '', releve: { position: [0, 0], precision: 8, date: 0, recu: 1000 } } as unknown as Suivi;
  it('ne dit « sur le tracé » que si on le sait', () => {
    expect(texteSuivi(suivi, 2000)).toContain('Sur le tracé');
    expect(texteSuivi(suivi, 1000 + 5 * 60_000)).toBe('Dernière position reçue il y a 5 min');
    expect(texteSuivi({ ...suivi, ecart: 3000, releve: { ...suivi.releve!, precision: 400 } }, 2000)).toContain('non surveillé');
    expect(texteSuivi({ ...suivi, ecart: 80 }, 2000)).toContain('À 80 m du tracé');
  });
});

it('donne l’heure limite de départ, pauses comprises, et signale un jour trop court', () => {
  const lieu: [number, number] = [6.9, 45.47];
  const { coucher, lever } = soleil(lieu, new Date('2026-12-30T12:00:00'))!;
  expect((coucher.getTime() - lever.getTime()) / 3_600_000).toBeCloseTo(8.7, 0);
  const r = departLimite(lieu, '2026-12-30', 4)!;
  expect(coucher.getTime() - r.limite.getTime()).toBe(5 * 3_600_000);
  expect([r.deNuit, departLimite(lieu, '2026-12-30', 9)!.deNuit]).toEqual([false, true]);
});

it('découpe le profil d’un GPX, dans les deux sens', () => {
  const profil = [{ d: 0, alt: 0 }, { d: 1000, alt: 100 }, { d: 2000, alt: 300 }];
  expect(extraireProfil(profil, 500, 1500)).toEqual([{ d: 0, alt: 50 }, { d: 500, alt: 100 }, { d: 1000, alt: 200 }]);
  expect(extraireProfil(profil, 500, 1500, true).map((p) => [p.d, p.alt])).toEqual([[0, 200], [500, 100], [1000, 50]]);
});

it('exporte la trace réelle avec les heures, coupée aux interruptions', () => {
  const p = (lon: number, date: number) => ({ position: [lon, 45] as [number, number], date });
  const m = couperTrace([p(6, 0), p(6.0001, 1000), p(6.1, 2000), p(6.1001, 3000)]);
  expect(m.map((x) => x.length)).toEqual([2, 2]);
  const gpx = ecrireGpx('x', m.map((x) => x.map((y) => y.position)), m.map((x) => x.map((y) => y.date)));
  expect(gpx.match(/<trkseg>/g)).toHaveLength(2);
  expect(gpx).toContain('<time>1970-01-01T00:00:01.000Z</time>');
  expect(nomFichier('Tour de l’Été (12 km)')).toBe('tour-de-l-ete-12-km');
});

describe('partage par fichier', () => {
  const rando: Randonnee = {
    id: 'a', nom: 'Tour', creeLe: 1, ligne: [[6.9, 45.45], [7, 45.45]], profil: [{ d: 0, alt: 1000 }, { d: 7800, alt: null }],
    pois: [{ ...refuge('R', 3000), fiche: { equipements: ['Eau : Oui'], telephones: [] }, lien: 'https://www.refuges.info/point/1' }],
    nuits: ['R'], manques: [], cartes: true, depart: '2026-12-30', gr: '55', heureDepart: '07:30',
    origine: { source: 'ign', majLe: '2025-10-17' }, releves: { refuges: 5, lieux: 6 },
    lieux: [{ id: 'L', nom: 'Cascade', categorie: 'nature', nature: 'Cascade', position: [6.95, 45.45], d: 3900, ecart: 20, remarquable: true, majLe: '2019-09-20', precision: 30 }],
    sorties: [{ id: 's1', d: 2000, route: 'D87', metres: 500, plus: 10, moins: 40, trace: [[6.92, 45.45], [6.92, 45.454]] }],
  };
  it('relit ce qu’il écrit, avec un nouvel identifiant et sans les cartes', () => {
    const { cartes: _, ...reste } = rando;
    expect(lirePartage(ecrirePartage(rando), 5000)).toEqual({ ...reste, id: `${(5000).toString(36)}p`, creeLe: 5000 });
  });
  it('refuse un fichier abîmé et retire un lien étranger', () => {
    const avec = (c: object) => JSON.stringify({ format: 'carte-rando', version: 1, rando: { ...rando, ...c } });
    for (const mauvais of ['{', '{}', 'null', avec({ ligne: [[6, 45]] }), avec({ ligne: [[6, 45], ['x', 45]] }), avec({ profil: 'x' }), avec({ depart: 'demain' }), avec({ gr: '../x' }), avec({ heureDepart: '25:00' }), avec({ lieux: [{ nom: 'x' }] }), avec({ sorties: [{ trace: [] }] })])
      expect(() => lirePartage(mauvais)).toThrow();
    expect(lirePartage(avec({ pois: [{ ...rando.pois[0], lien: 'javascript:alert(1)' }] })).pois[0]!.lien).toBeUndefined();
  });
});
