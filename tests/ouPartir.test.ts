import { describe, expect, it } from 'vitest';
import catalogue from '../src/donnees/catalogue.json';
import { accesDe, creerFiche, heuresCumulees, heuresEntre, parKilometre, resituer, type Acces, type FicheItineraire } from '../src/lib/fiche';
import { longueur } from '../src/lib/geo';
import { MASSIFS } from '../src/lib/massifs';
import { bonsMois, conditions, decouper, departDuMois, direMois, suggerer, tropLongs } from '../src/lib/ouPartir';
import { REGLAGES_PAR_DEFAUT, type Position, type Transport } from '../src/types';

const r = REGLAGES_PAR_DEFAUT; // 3 km/h, 400 m/h, 6 h par jour : 18 km de plat
const acces = (km: number, type: Acces['type'] = 'train', nom = `G${km}`): Acces => ({ d: km * 1000, nom, type, ecart: 0, position: [6, 45] });
const fiche = (km: number, l: Acces[], c: Partial<FicheItineraire> = {}): FicheItineraire => ({ total: km * 1000, boucle: false, milieu: [6, 45], km: Array.from({ length: km }, () => [1000, 0, 0]), acces: l, ...c });
const climat = (neige: number[]): FicheItineraire['climat'] => [{ d: 0, alt: 1000, tmin: Array(12).fill(15), tmax: Array(12).fill(20), pluie: Array(12).fill(30), neige: Array.from({ length: 7 }, (_, i) => neige.map((n) => (i >= 4 ? n : 0))) }];
const ete = [100, 100, 100, 90, 70, 20, 0, 0, 0, 10, 60, 100];

describe('fiche d’un itinéraire', () => {
  it('répartit la montée par kilomètre, sans le bruit', () => {
    const p = [0, 500, 1000, 1500, 2000].map((d, i) => ({ d, alt: [100, 103, 160, 260, 200][i]! }));
    expect(parKilometre(p, 2000)).toEqual([[103, 0, 0], [260, 160, 60]]);
    const f = fiche(10, [], { km: Array.from({ length: 10 }, (): [number, number, number] => [0, 40, 0]) });
    expect(heuresEntre(heuresCumulees(f, r), 2500, 5500)).toBeCloseTo(1 + 0.3);
  });
  const ligne = Array.from({ length: 41 }, (_, i): Position => [6.3, 44.9 - i * 0.009]);
  const t = (nom: string, type: Transport['type'], d: number, ecart: number, x: Partial<Transport> = {}): Transport => ({ id: nom, nom, type, position: [6.3, 44.7], d, ecart, ...x });
  it('garde un accès par endroit, le train d’abord, et décrit les bouts', () => {
    const l = accesDe(ligne, longueur(ligne), [t('Gare A', 'train', 0, 400, { depart: { vol: 400, pied: 500 } }), t('Car', 'car', 20_000, 50), t('Gare B', 'train', 21_000, 900), t('Loin', 'train', 30_000, 9000), t('Gare Touristique', 'train', 30_000, 100), t('Excursions', 'bateau', 10_000, 50)]);
    expect(l.map((a) => [a.nom, a.type])).toEqual([['Gare A', 'train'], ['Gare B', 'train'], ['Arrivée', 'bout']]);
  });
  it('retrouve un accès sur le tracé d’aujourd’hui, sans se laisser prendre par une boucle', () => {
    const total = longueur(ligne);
    const f = creerFiche(ligne, [], []);
    expect(resituer(ligne, total, f, { d: 20_100, position: ligne[20]! })).toBeCloseTo(total / 2, -2);
    expect(resituer(ligne, total, f, { d: 5000, position: ligne[35]! })).toBeCloseTo(5000, -2);
    expect(resituer(ligne, total, f, { d: f.total, position: ligne[0]! })).toBe(total);
  });
});

describe('découper', () => {
  it('coupe aux gares plutôt qu’aux arrêts de car, sans dépasser la durée', () => {
    const f = fiche(200, [acces(0), acces(48, 'car'), acces(52), acces(100), acces(103, 'car'), acces(150), acces(200)]);
    const l = decouper(f, 3, 6, r);
    expect(l.map((m) => m.a.d / 1000)).toEqual([52, 100, 150, 200]);
    expect(l.every((m) => m.jours <= 3 && !m.trop)).toBe(true);
  });
  it('dit quand rien ne permet de couper', () => {
    expect(decouper(fiche(200, [acces(0), acces(150), acces(200)]), 3, 6, r)[0]).toMatchObject({ trop: true, jours: 8 });
  });
});

describe('où partir', () => {
  const fiches = {
    montagne: fiche(70, [acces(0), acces(70)], { km: Array.from({ length: 70 }, () => [2500, 0, 0]), climat: climat(ete) }),
    plaine: fiche(70, [acces(0, 'bout'), acces(70, 'bout')], { climat: climat(ete), tente: 'i'.repeat(70) }),
  };
  it('écarte la neige l’hiver, et préfère le train l’été', () => {
    const d = (mois: number) => suggerer(fiches, { mois, jours: 4, reglages: { ...r, tente: true } });
    expect(d(1)[0]!.id).toBe('plaine');
    expect(d(1).at(-1)).toMatchObject({ id: 'montagne', verdict: 'deconseille' });
    expect(d(7)[0]).toMatchObject({ id: 'montagne', verdict: 'bon', entier: true });
    expect(d(7)[1]!.tenteInterdite).toBe(1);
  });
  it('ne propose rien de plus long que demandé', () => {
    expect(suggerer(fiches, { mois: 7, jours: 2, reglages: r })).toEqual([]);
  });
  it('signale ce qui est trop long, et la saison des cyclones', () => {
    expect(tropLongs(fiches, { mois: 7, jours: 2, reglages: r })).toEqual([{ id: 'montagne', jours: 4 }, { id: 'plaine', jours: 4 }]);
    const ile = { ...fiches.plaine, milieu: [55.5, -21.1] as Position };
    const s = (mois: number) => suggerer({ ile }, { mois, jours: 4, reglages: r })[0]!;
    expect([s(1).verdict, s(7).verdict]).toEqual(['prudence', 'bon']);
  });
  it('laisse de côté le début d’un itinéraire hors du massif', () => {
    const f = { x: fiche(100, [acces(0), acces(50), acces(100)]) };
    expect(suggerer(f, { mois: 7, jours: 3, reglages: r }, { x: 40 })[0]!.morceau.de.d).toBe(50_000);
  });
  it('raccourcit les journées d’hiver', () => {
    expect(suggerer(fiches, { mois: 11, jours: 5, reglages: r })[0]!.parJour).toBeLessThan(6.5);
    expect(suggerer(fiches, { mois: 11, jours: 9, reglages: { ...r, heuresParJour: 10 } })[0]!.parJour).toBeLessThan(6.5);
  });
  it('dit la bonne saison en clair, Nouvel An compris', () => {
    const f = fiches.montagne;
    expect(direMois(bonsMois(f, { de: f.acces[0]!, a: f.acces[1]!, haut: 2500 }))).toBe('de juillet à septembre');
    expect([direMois([10, 11, 0, 1]), direMois([7]), direMois([3, 4, 8, 9])]).toEqual(['de novembre à février', 'en août', 'd’avril à mai et de septembre à octobre']);
  });
  it('choisit la prochaine date de ce mois', () => {
    const jour = new Date(2026, 11, 29);
    expect([departDuMois(11, jour), departDuMois(6, jour)]).toEqual([undefined, '2027-07-15']);
  });
});

it('le catalogue livré couvre tous les itinéraires des massifs, avec des valeurs plausibles', () => {
  const { fiches } = catalogue as unknown as { fiches: Record<string, FicheItineraire> };
  for (const { id, nom } of MASSIFS.flatMap((m) => m.itineraires)) {
    const f = fiches[id]!;
    expect(f, nom).toBeDefined();
    expect(f.km.length, nom).toBe(Math.ceil(f.total / 1000));
    expect(f.tente!.length, nom).toBe(f.km.length);
    expect(Math.max(...f.km.map((k) => k[0])), nom).toBeLessThan(3200);
    expect(f.acces[0]!.d, nom).toBe(0);
    const tout = { de: f.acces[0]!, a: f.acces.at(-1)!, haut: Math.max(...f.km.map((k) => k[0])) };
    expect(conditions(f, tout, 7)!.neige, `${nom} en août`).toBeLessThan(30);
  }
});
