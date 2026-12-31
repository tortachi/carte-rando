import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AvantDepart from '../src/components/AvantDepart';
import { controler, type Telephone } from '../src/lib/pret';
import { REGLAGES_PAR_DEFAUT, type MeteoJour, type PoiSurTrace, type Randonnee, type Transport } from '../src/types';

const JOUR = '2027-01-15'; // un vendredi
const MAINTENANT = Date.parse(`${JOUR}T08:00:00Z`);
const jours = (c: Partial<MeteoJour> = {}): MeteoJour[] => [0, 1, 2, 3].map((i) => ({ date: `2027-01-${15 + i}`, code: 1, tmin: 4, tmax: 12, pluie: 0, proba: 0, rafales: 20, nuit: { tmin: 4, pluie: 0, rafales: 10, orage: false }, ...c }));
const gare = (id: string, bout: 'depart' | 'arrivee', c: Partial<Transport> = {}): Transport => ({
  id, nom: `Gare ${id}`, type: 'train', position: [6, 45], d: 0, ecart: 100, [bout]: { vol: 500, pied: 600 },
  desserte: { trains: [20, 5, 4], cars: 0, du: '2027-01-11', au: '2027-02-07' }, ...c,
});
const camping: PoiSurTrace = { id: 'c', nom: 'Camping du Lac', type: 'refuge', detail: 'camping', position: [6.13, 45], d: 10_000, ecart: 20 };
/** 20 km tout plats, deux jours, tout est lu. */
const prete: Randonnee = {
  id: 'r', nom: 'Essai', creeLe: 1000, manques: [], ligne: [[6, 45], [6.2542, 45]], profil: [{ d: 0, alt: 500 }, { d: 20_000, alt: 500 }],
  pois: [camping], nuits: ['c'], reservations: [{ nuit: 'c', etat: 'reserve', date: JOUR, nuits: 1 }], depart: JOUR, cartes: true, releves: { reseau: 1 }, lieux: [], sorties: [{ id: 's', d: 10_000, route: 'D1', metres: 500, plus: 0, moins: 0, trace: [] }], zones: [],
  gares: [gare('A', 'depart'), gare('B', 'arrivee')], meteo: { releveLe: MAINTENANT - 3_600_000, points: [{ d: 9000, alt: 500, position: [6.1, 45], jours: jours() }] },
};
const tel: Telephone = { manquantes: 0, sauvegarde: MAINTENANT - 86_400_000, horsLigne: true, position: 'granted' };
const voir = (r: Partial<Randonnee> = {}, t: Partial<Telephone> = {}) =>
  Object.fromEntries(controler({ ...prete, ...r }, REGLAGES_PAR_DEFAUT, { ...tel, ...t }, { faits: 3, nombre: 3 }, JOUR, MAINTENANT).map((p) => [p.id, p]));

describe('contrôle avant départ', () => {
  it('ne signale rien quand tout est prêt', () => {
    expect(Object.values(voir()).filter((p) => p.etat !== 'bon')).toEqual([]);
    expect(voir().reservations!.texte).toBe('1 sur 1, au jour prévu.');
  });
  it('réclame ce qui n’est pas réservé, ou réservé pour un autre jour', () => {
    expect(voir({ reservations: [] }).reservations).toMatchObject({ etat: 'attention', texte: 'Pas encore réservé : Camping du Lac.' });
    expect(voir({ reservations: [{ nuit: 'c', etat: 'paye', date: '2027-01-20' }] }).reservations).toMatchObject({ etat: 'attention', texte: expect.stringContaining('votre plan dit le ven. 15 janv.') });
    expect(voir({ nuits: [] })).not.toHaveProperty('reservations');
  });
  it('annonce les passages difficiles, et ne prend pas le silence pour « facile »', () => {
    const passage = { type: 'echelle' as const, de: 4200, a: 4210, position: [6, 45] as [number, number] };
    expect(voir()).not.toHaveProperty('difficulte');
    expect(voir({ difficulte: { passages: [passage], metres: [20_000, 0, 0, 0, 0, 0] } }).difficulte).toMatchObject({ etat: 'attention', texte: expect.stringContaining('Échelle ou barreaux au km 4,2') });
    expect(voir({ difficulte: { passages: [], metres: [20_000, 0, 0, 0, 0, 0] } }).difficulte!.etat).toBe('bon');
    expect(voir({ difficulte: { passages: [], metres: [0, 0, 0, 0, 0, 0] } }).difficulte).toMatchObject({ etat: 'attention', texte: expect.stringContaining('non renseignée') });
  });
  it('dit ce que le téléphone n’a pas', () => {
    const p = voir({}, { manquantes: 12, sauvegarde: null, horsLigne: false, position: 'denied' });
    expect([p.cartes, p.appli, p.gps, p.sauvegarde].map((x) => x!.etat)).toEqual(['manque', 'manque', 'manque', 'attention']);
    expect(voir({}, { manquantes: null }).cartes!.etat).toBe('attente');
    expect(voir({}, { manquantes: 9, tropGrand: true }).cartes).not.toHaveProperty('action');
    // Sans réponse du téléphone, on ne prétend rien.
    expect(voir({}, { sauvegarde: undefined, position: undefined, horsLigne: undefined })).not.toHaveProperty('gps');
    expect(voir({ creeLe: MAINTENANT }).sauvegarde!.texte).toContain('n’est pas dans la dernière');
  });
  it('réclame les nuits d’une rando trop longue pour un jour', () => {
    expect(voir({ nuits: [] }).nuits).toMatchObject({ etat: 'manque', texte: expect.stringContaining('d’une traite') });
  });
  it('voit qu’en partant trop tard on arrive de nuit', () => {
    // 3 h 20 de marche, un peu plus de 4 h avec les pauses ; coucher du soleil vers 17 h.
    expect(voir({ heureDepart: '14:00' }).nuits).toMatchObject({ etat: 'attention', texte: expect.stringContaining('En partant à 14 h 00, arrivée de nuit') });
    expect(voir({ heureDepart: '11:00' }).nuits!.etat).toBe('bon');
  });
  it('ne réclame pas sans fin des altitudes que personne ne connaît', () => {
    expect(voir({ profil: [{ d: 0, alt: 500 }, { d: 10_000, alt: null }, { d: 20_000, alt: 500 }] }).donnees!.etat).toBe('attention');
    expect(voir({ profil: [{ d: 0, alt: null }] }).donnees!.etat).toBe('manque');
  });
  it('refuse un bivouac interdit', () => {
    const ici = { ...camping, id: 'biv-1', detail: 'bivouac' };
    const zones = [{ id: 'x', nom: 'Réserve', type: 'integrale' as const, passages: [{ de: 9000, a: 11_000, entree: [6.1, 45] as [number, number] }] }];
    expect(voir({ pois: [ici], nuits: ['biv-1'], zones }).nuits).toMatchObject({ etat: 'manque', texte: expect.stringContaining('interdit') });
  });
  it('juge la météo des jours de marche', () => {
    const meteo = (c: Partial<MeteoJour>, releveLe = MAINTENANT) => ({ meteo: { ...prete.meteo!, releveLe, points: [{ ...prete.meteo!.points[0]!, jours: jours(c) }] } });
    expect(voir(meteo({ orage: { de: 15, a: 18 } })).meteo).toMatchObject({ etat: 'attention', texte: expect.stringContaining('orage entre 15 h et 18 h') });
    expect(voir(meteo({}, MAINTENANT - 3 * 86_400_000)).meteo!.etat).toBe('manque');
    expect(voir({ depart: '2027-03-15' }).meteo!.texte).toContain('Trop tôt');
    expect(voir({ depart: '2027-01-18' }).meteo).toMatchObject({ etat: 'attention', texte: expect.stringContaining('Pas de prévision pour 1 jour') });
  });
  it('regarde les trains du jour où l’on arrive et où l’on repart', () => {
    // Départ le vendredi, retour le samedi.
    const sansSamedi = { desserte: { trains: [20, 0, 4] as [number, number, number], cars: 0, du: '2027-01-11', au: '2027-02-07' } };
    expect(voir({ gares: [gare('A', 'depart', sansSamedi), gare('B', 'arrivee')] }).trajet!.etat).toBe('bon');
    expect(voir({ gares: [gare('A', 'depart'), gare('B', 'arrivee', sansSamedi)] }).trajet!.texte).toBe('Pour repartir : aucun train SNCF le samedi à Gare B.');
    expect(voir({ gares: [] }).trajet!.texte).toMatch(/^Pour venir et repartir/);
    expect(voir({ gares: [gare('A', 'depart')] }).trajet!.texte).toContain('aucune gare connue');
    expect(voir({ depart: '2027-07-01' }).trajet!.texte).toContain('autre période');
  });
  it('signale un départ passé, mais pas une rando en cours', () => {
    expect(voir({ depart: '2027-01-10' }).date!.etat).toBe('manque');
    expect(voir({ depart: '2027-01-14' }).date!.etat).toBe('bon');
    expect(voir({ depart: undefined }).date!.etat).toBe('attention');
  });
});

describe('écran', () => {
  afterEach(cleanup);
  it('met les manques en tête et lance l’action', () => {
    const surCartes = vi.fn();
    render(<AvantDepart rando={{ ...prete, meteo: undefined } as unknown as Randonnee} reglages={REGLAGES_PAR_DEFAUT} alertes={{ bulletins: null, territoires: null, etat: '', lire: async () => {} }} manquantes={5} tropGrand={false} message="" occupe={false} surCartes={surCartes} surActualiser={vi.fn()} />);
    expect(screen.getAllByRole('listitem', { hidden: true })[0]!.textContent).toContain('Cartes hors ligne');
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger : Cartes hors ligne', hidden: true }));
    expect(surCartes).toHaveBeenCalledOnce();
  });
});
