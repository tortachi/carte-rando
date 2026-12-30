import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Acces from '../src/components/Acces';
import { lienTrajets, quitterGare, rejoindreGare } from '../src/lib/correspondance';
import { avecDesserte, direDesserte, sansTrain } from '../src/lib/desserte';
import { garesARelier } from '../src/lib/gareAGare';
import { ecrirePartage, lirePartage } from '../src/lib/partage';
import { ajouterMinutes } from '../src/lib/dates';
import { garesLeLong } from '../src/lib/sources/transports';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee, type Transport } from '../src/types';

const reglages = { ...REGLAGES_PAR_DEFAUT, vitesseKmh: 3 };
const gare = (x: Partial<Transport>): Transport => ({ id: 'g', nom: 'Gare de Test', type: 'train', position: [6, 45], d: 0, ecart: 0, ...x });
/** 7,86 km à plat : 2 h 37 de marche. */
const rando = (x: Partial<Randonnee> = {}): Randonnee => ({ id: 'a', nom: 'A', creeLe: 1, ligne: [[6, 45], [6.1, 45]], profil: [{ d: 0, alt: 100 }, { d: 7863, alt: 100 }], pois: [], nuits: [], manques: [], cartes: false, ...x });
afterEach(() => vi.unstubAllGlobals());

describe('heures de train', () => {
  it('compte la marche et une marge, dans les deux sens', () => {
    expect([ajouterMinutes('08:00', -50), ajouterMinutes('00:30', -60), ajouterMinutes('23:30', 45)]).toEqual([{ heure: '07:10', jour: 0 }, { heure: '23:30', jour: -1 }, { heure: '00:15', jour: 1 }]);
    // 3 km : une heure, plus un quart d'heure.
    expect(quitterGare({}, 3000, reglages)).toBe('06:45');
    expect(quitterGare({ heureDepart: '02:00' }, 9000, reglages)).toBeNull();
    expect(rejoindreGare(rando({ depart: '2027-07-01' }), 3000, reglages)).toEqual({ date: '2027-07-01', heure: '12:32' });
    expect(rejoindreGare(rando({ heureDepart: '20:00' }), 9000, reglages)).toBeNull();
  });
  it('n’envoie que la position de la gare', () => {
    expect(lienTrajets(gare({}), 'aller')).toBe('https://www.google.com/maps/dir/?api=1&destination=45.00000%2C6.00000&travelmode=transit');
    expect(lienTrajets(gare({}), 'retour')).toContain('origin=');
  });
});

it('ne confond pas une panne et une gare hors de portée', () => {
  const voir = (r: Partial<Randonnee>) => render(<Acces rando={rando(r)} reglages={reglages} total={7863} surCreer={vi.fn()} />);
  voir({ gares: [gare({ depart: { vol: 5000, nonCalcule: true } }), gare({ id: 'h', nom: 'Gare de Loin', arrivee: { vol: 30_000 } })], arrets: [] });
  expect(screen.getByText(/chemin à pied pas calculé/)).toBeTruthy();
  expect(screen.getByText(/à rejoindre autrement/)).toBeTruthy();
  voir({ arrets: [] });
  expect(screen.getAllByText(/Gares pas encore lues/).length).toBe(2);
});

const service = (reponses: { itineraire: number; elements?: unknown[] }) => vi.fn(async (url: string, _o?: unknown) => {
  if (url.includes('itineraire')) return new Response('', { status: reponses.itineraire });
  if (url.includes('interpreter')) return new Response(JSON.stringify({ elements: reponses.elements ?? [] }));
  return new Response(JSON.stringify({ features: [{ properties: { cleabs: 'G', nature: 'Gare voyageurs uniquement', toponyme: 'Gare' }, geometry: { coordinates: [6.01, 45.01] } }] }));
});
it('retient que le chemin n’a pas pu être calculé, pas qu’il n’existe pas', async () => {
  vi.stubGlobal('fetch', service({ itineraire: 403 }));
  expect((await garesLeLong(rando().ligne))[0]!.depart).toMatchObject({ nonCalcule: true });
  vi.stubGlobal('fetch', service({ itineraire: 404 }));
  expect((await garesLeLong(rando().ligne))[0]!.depart).not.toHaveProperty('nonCalcule');
});
it('cherche aussi les gares à l’étranger, dans OpenStreetMap', async () => {
  const f = service({ itineraire: 500, elements: [
    { type: 'node', id: 1, lat: 57.28, lon: -5.71, tags: { railway: 'station', name: 'Kyle of Lochalsh' } }, { type: 'node', id: 2, lat: 57.25, lon: -5.9, tags: { amenity: 'ferry_terminal', name: 'Armadale' } },
  ] });
  vi.stubGlobal('fetch', f);
  const skye: Position[] = [[-6.2, 57.3], [-5.9, 57.25]];
  const g = await garesLeLong(skye);
  expect(g.map((x) => [x.nom, x.type, !!x.depart, !!x.arrivee]).sort()).toEqual([['Armadale', 'bateau', true, true], ['Kyle of Lochalsh', 'train', true, true]]);
  expect(g.find((x) => x.type === 'train')!.arrivee).toMatchObject({ nonCalcule: true });
  expect(f.mock.calls.every(([u]) => u.includes('interpreter'))).toBe(true);
});

describe('desserte', () => {
  const en = async (position: Position, x: Partial<Transport> = {}) => (await avecDesserte([gare({ position, ...x })]))[0]!;
  it('lit les horaires de la vraie gare, et distingue « aucun train » de « inconnu »', async () => {
    const grenoble = await en([5.7146, 45.1915]);
    expect(grenoble.desserte!.trains[0]).toBeGreaterThan(50);
    expect(sansTrain(grenoble)).toBe(false);
    // En pleine montagne : aucune gare ouverte à moins de 700 m.
    expect(sansTrain(await en([6.35, 44.92]))).toBe(true);
    // Fontainebleau-Avon, ouverte mais hors de ce fichier d'horaires.
    expect((await en([2.7266, 48.4169])).desserte).toBeUndefined();
    expect((await en([6.35, 44.92], { type: 'car' })).desserte).toBeUndefined();
  });
  it('écrit ce qu’il faut savoir avant de réserver', () => {
    const d = { du: '2027-01-11', au: '2027-02-07', cars: 0 };
    expect(direDesserte({ ...d, trains: [4, 0, 0], dernier: 1113 })).toBe('Trains par jour, tous sens : 4 en semaine, aucun le samedi, aucun le dimanche · dernier vers 18 h 33 en semaine · ⚠ rien le samedi ni le dimanche');
    expect(direDesserte({ ...d, trains: [0, 0, 0], cars: 27 })).toBe('⚠ Aucun train SNCF du 11 janvier au 7 février, mais environ 27 cars SNCF par jour en semaine');
  });
  it('survit au partage, et propose une vraie gare avant une gare vide', () => {
    const vide = gare({ id: 'v', nom: 'Vide', depart: { vol: 900, pied: 1000 }, desserte: { trains: [0, 0, 0], cars: 0, du: '2027-01-11', au: '2027-02-07' } });
    const vraie = gare({ id: 'w', nom: 'Vraie', depart: { vol: 4000, pied: 5000 }, desserte: { trains: [9, 7, 7], cars: 0, dernier: 1212, du: '2027-01-11', au: '2027-02-07' } });
    const r = rando({ gares: [vide, vraie] });
    expect(lirePartage(ecrirePartage(r)).gares).toEqual(r.gares);
    expect(garesARelier(r).depart.map((g) => g.gare.nom)).toEqual(['Vraie', 'Vide']);
  });
});
it('ne dit pas fermée une gare d’Île-de-France ou de Gisors, dont les horaires sont ailleurs', async () => {
  const [gisors, perdue] = await avecDesserte([gare({ position: [1.7867, 49.2847] }), gare({ position: [3.9, 44.9] })]);
  expect(gisors!.desserte).toBeUndefined();
  expect(sansTrain(perdue!)).toBe(true);
});
