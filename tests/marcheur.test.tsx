// Compléments pour le marcheur : lune, meilleur jour, agenda, UTM, QR, budget, sac, demi-tour, immobilité.
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ApresRando from '../src/components/ApresRando';
import BudgetRando from '../src/components/BudgetRando';
import SecoursPlus from '../src/components/SecoursPlus';
import SurveillerMarche from '../src/components/SurveillerMarche';
import PoidsSac from '../src/components/PoidsSac';
import type { Suivi } from '../src/hooks/useSuivi';
import { dansCadre } from '../src/lib/affiche';
import { ecrireAgenda, plier } from '../src/lib/agenda';
import { departAuFrais, heuresDorees, lune } from '../src/lib/astres';
import * as db from '../src/lib/db';
import { dupliquer } from '../src/lib/dupliquer';
import { batterieDans, heureDemiTour, rappelsDus, surPlaceDepuis } from '../src/lib/marche';
import { meilleursDeparts } from '../src/lib/meilleurJour';
import { ecrirePartage, lireFiche } from '../src/lib/partage';
import { budget, lireDivers, peser, reunirDivers } from '../src/lib/perso';
import { qr } from '../src/lib/qr';
import { lireSauvegarde, restaurer, sauvegarder } from '../src/lib/sauvegarde';
import { atteints } from '../src/lib/sommets';
import { direUtm, enUtm } from '../src/lib/utm';
import { REGLAGES_PAR_DEFAUT, type MeteoJour, type Position, type Randonnee } from '../src/types';

const est = (n: number): Position[] => Array.from({ length: n }, (_, i) => [6 + i * 0.001, 45]);
const rando = (plus: Partial<Randonnee> = {}): Randonnee => ({ id: 'r', nom: 'Essai', creeLe: 0, ligne: est(100), profil: [{ d: 0, alt: 1000 }, { d: 7800, alt: 1000 }], pois: [], nuits: [], manques: [], ...plus });
const jour = (date: string, plus: Partial<MeteoJour> = {}): MeteoJour => ({ date, code: 1, tmin: 5, tmax: 18, pluie: 0, proba: 0, rafales: 10, ...plus });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('ciel', () => {
  it('lune : phases connues', () => {
    expect(lune(new Date('2024-04-08T18:21:00Z')).nom).toBe('nouvelle lune'); // éclipse totale de Soleil
    expect(lune(new Date('2025-09-07T18:09:00Z')).nom).toBe('pleine lune'); // éclipse totale de Lune
    expect(lune(new Date('2025-09-07T18:09:00Z')).eclairee).toBeGreaterThan(0.97);
  });
  it('heures dorées entre lever et coucher', () => {
    const h = heuresDorees([6, 45], new Date('2027-06-21T11:00:00Z'))!;
    expect(h.lever < h.matin && h.matin < h.soir && h.soir < h.coucher).toBe(true);
    expect((h.matin.getTime() - h.lever.getTime()) / 60_000).toBeGreaterThan(30);
  });
  it('chaleur : partir plus tôt, jamais avant le jour, rien s’il fait bon', () => {
    expect(departAuFrais(32, 5, 9, 6)).toBe(6.5);
    expect(departAuFrais(32, 10, 9, 6)).toBe(5.5);
    expect(departAuFrais(22, 5, 9, 6)).toBeNull();
    expect(departAuFrais(32, 3, 6, 6)).toBeNull();
  });
});

it('meilleur jour : l’orage recule, un jour sans prévision est écarté', () => {
  const meteo = { releveLe: 0, points: [{ d: 0, alt: 1000, position: [6, 45] as Position, jours: [jour('2027-07-01', { code: 95 }), jour('2027-07-02'), jour('2027-07-03', { pluie: 10, proba: 90, code: 61 })] }] };
  expect(meilleursDeparts(rando({ meteo }), REGLAGES_PAR_DEFAUT, '2027-07-01').map((d) => d.date)).toEqual(['2027-07-02', '2027-07-03', '2027-07-01']);
  expect(meilleursDeparts(rando(), REGLAGES_PAR_DEFAUT)).toEqual([]);
});

it('agenda : un événement par étape, textes protégés, lignes de 75 octets au plus', () => {
  const t = { metres: 12_000, plus: 500, moins: 400, heures: 5, reliefConnu: true };
  const ics = ecrireAgenda({ id: 'r', nom: 'Tour, du lac' }, [{ id: 'a', nom: 'Refuge des Évettes et d’un nom vraiment très long pour voir', date: '2027-12-31', temps: t, repos: false }, { id: 'arrivee', nom: 'Arrivée', date: '2028-01-01', temps: t, repos: false }]);
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(ics).toContain('SUMMARY:Tour\\, du lac : ');
  expect(ics).toContain('DTEND;VALUE=DATE:20280101');
  expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  expect(plier('é'.repeat(80)).replaceAll('\r\n ', '')).toBe('é'.repeat(80));
});

it('UTM : tour Eiffel, hémisphère sud, pôle', () => {
  const u = enUtm([2.2945, 48.8582])!;
  expect([u.fuseau, u.bande]).toEqual([31, 'U']);
  expect(Math.abs(u.est - 448_251)).toBeLessThan(15);
  expect(Math.abs(u.nord - 5_411_943)).toBeLessThan(15);
  expect(enUtm([55.5, -21.1])!.nord).toBeGreaterThan(7_000_000);
  expect(direUtm([0, 89])).toBe('');
});
it('QR code : taille de la version, repères aux trois coins, trop long refusé', () => {
  const m = qr('geo:45.12345,6.12345')!;
  expect(m).toHaveLength(25);
  expect([m[0]![0], m[0]![24], m[24]![0], m[1]![1]]).toEqual([true, true, true, false]);
  expect(qr('x'.repeat(2000))).toBeNull();
});

describe('perso', () => {
  const perso = { personnes: 2, frais: [{ nom: 'Train', prix: 50 }], poids: { a: 1200, b: 300 }, porteurs: { a: 'Lou' }, avis: { note: 4, texte: 'Beau' } };
  it('budget et poids', () => {
    expect(budget(100, perso)).toEqual({ nuits: 100, autres: 50, total: 150, parPersonne: 75 });
    expect(peser(['a', 'b', 'c'], perso)).toEqual({ total: 1500, sansPoids: 1, porteurs: [{ nom: 'Lou', grammes: 1200 }, { nom: '', grammes: 300 }] });
  });
  it('gardé et relu, jamais partagé, copie sans avis ni frais', () => {
    const r = rando({ perso, depart: '2027-07-01', reservations: [] });
    expect(lireFiche(JSON.parse(JSON.stringify(r)), 'r').perso).toEqual(perso);
    expect(ecrirePartage(r)).not.toContain('Train');
    const c = dupliquer(r, 5);
    expect(c.perso).toEqual({ personnes: 2, poids: perso.poids, porteurs: perso.porteurs });
    expect([c.id === r.id, c.depart, c.reservations]).toEqual([false, undefined, undefined]);
  });
  it('fiche et modèles : valeurs abîmées ignorées, ce téléphone l’emporte', () => {
    expect(lireDivers({ fiche: { nom: 'A', groupe: 3 }, modelesSac: [{ nom: 'x', affaires: ['Duvet', 4], poids: { Duvet: 900, y: -1 } }, 5], objectifKm: -2 })).toEqual({ fiche: { nom: 'A' }, modelesSac: [{ nom: 'x', affaires: ['Duvet'], poids: { Duvet: 900 } }] });
    expect(reunirDivers({ objectifKm: 10 }, { objectifKm: 20, fiche: { nom: 'B' } })).toEqual({ fiche: { nom: 'B' }, objectifKm: 10 });
  });
  it('dans la sauvegarde', async () => {
    await db.enregistrerRandonnee(rando({ perso }));
    await db.ecrireValeur('divers', { fiche: { nom: 'A' }, objectifKm: 300 });
    const { fichier } = await sauvegarder();
    expect((await lireSauvegarde(fichier)).contenu).toMatchObject({ divers: { fiche: { nom: 'A' }, objectifKm: 300 }, randos: [{ rando: { perso } }] });
    await db.ecrireValeur('divers', undefined);
    await restaurer(fichier);
    expect(await db.lireValeur('divers')).toEqual({ fiche: { nom: 'A' }, objectifKm: 300 });
  });
});

describe('en marche', () => {
  const p = (date: number, lon: number) => ({ date, position: [lon, 45] as Position });
  it('sur place depuis le premier point resté proche', () => {
    expect(surPlaceDepuis([p(0, 6), p(100, 6.01), p(200, 6.0101)], p(900, 6.0102))).toBe(100);
    expect(surPlaceDepuis([])).toBeNull();
  });
  it('rappels, demi-tour, batterie', () => {
    expect(rappelsDus(31 * 60_000, { boire: 0, manger: 0 })).toEqual(['boire']);
    expect(rappelsDus(125 * 60_000, { boire: 0, manger: 0 })).toEqual(['manger', 'boire']);
    const t = heureDemiTour(rando().profil, 6000, [6, 45], { vitesseKmh: 3, monteeMh: 400 }, new Date('2027-06-21T10:00:00Z'))!;
    expect(t.heures).toBeCloseTo(2, 1);
    expect(t.limite.toISOString().slice(0, 13)).toMatch(/2027-06-21T(16|17)/); // coucher vers 19 h 20 TU, moins 2 h 30
    expect(batterieDans([{ date: 0, niveau: 0.8 }, { date: 3_600_000, niveau: 0.7 }], 3)).toBeCloseTo(0.4);
    expect(batterieDans([{ date: 0, niveau: 0.8 }], 3)).toBeNull();
  });
  it('sommets à moins de 80 m de la trace', () => {
    const r = { sommets: [{ nom: 'Pic', position: [6, 45] as Position, alt: 2000, rang: 1 }, { nom: 'Loin', position: [7, 45] as Position, alt: 2000, rang: 1 }] };
    expect(atteints(r, [p(5, 6.0003)])).toEqual([{ nom: 'Pic', date: 5 }]);
  });
  it('sans mouvement : l’alerte demande si tout va bien, et se tait après la réponse', () => {
    const t = Date.now();
    const releve = { position: [6, 45] as Position, precision: 5, date: t, recu: t };
    const suivi = { actif: true, releve, d: 3000, marchee: [{ rando: 'r', date: t - 25 * 60_000, position: [6, 45], precision: 5 }] } as unknown as Suivi;
    render(<SurveillerMarche rando={rando()} suivi={suivi} reglages={{ ...REGLAGES_PAR_DEFAUT, immobileMin: 20, son: false, vibration: false }} heuresBut={1} surReglages={() => {}} />);
    expect(screen.getByRole('alert').textContent).toContain('depuis 25 min');
    fireEvent.click(screen.getByText('Oui, tout va bien'));
    expect(screen.queryByText('Oui, tout va bien')).toBeNull();
  });
});

describe('écrans', () => {
  it('budget : une dépense s’ajoute', () => {
    const surPerso = vi.fn();
    render(<BudgetRando rando={rando()} nuits={40} surPerso={surPerso} />);
    fireEvent.change(screen.getByLabelText('Dépense'), { target: { value: 'Train' } });
    fireEvent.change(screen.getByLabelText('Prix en euros'), { target: { value: '12,50' } });
    fireEvent.click(screen.getByText('Ajouter'));
    expect(surPerso).toHaveBeenCalledWith({ frais: [{ nom: 'Train', prix: 12.5 }] });
  });
  it('note : un second appui la retire', () => {
    const surPerso = vi.fn();
    render(<ApresRando rando={rando({ perso: { avis: { note: 4, texte: '' } } })} reglages={REGLAGES_PAR_DEFAUT} surPerso={surPerso} />);
    fireEvent.click(screen.getByLabelText('4 étoiles'));
    expect(surPerso).toHaveBeenCalledWith({ avis: { note: 0, texte: '' } });
  });
  it('secours : UTM, QR, fiche enregistrée', async () => {
    render(<SecoursPlus position={[6, 45]} />);
    expect(screen.getByText(/^32T/)).toBeTruthy();
    fireEvent.click(screen.getByText('Position en QR code'));
    expect(screen.getByRole('img', { name: 'QR code de la position' })).toBeTruthy();
    const champ = await screen.findByLabelText('Allergies');
    fireEvent.change(champ, { target: { value: 'Pénicilline' } });
    fireEvent.blur(champ);
    await waitFor(async () => expect(await db.lireValeur('divers')).toMatchObject({ fiche: { allergies: 'Pénicilline' } }));
  });
  it('sac : une liste gardée se reprend ailleurs, avec ses poids', async () => {
    await db.ecrireValeur('divers', { modelesSac: [{ nom: 'Été', affaires: ['Duvet', 'Bâtons'], poids: { Duvet: 900, Bâtons: 400 } }] });
    const surModifier = vi.fn();
    render(<PoidsSac rando={rando()} affaires={[{ id: 'duvet', nom: 'Duvet' }]} prets={[]} surModifier={surModifier} />);
    fireEvent.click(await screen.findByText('Reprendre'));
    expect(surModifier).toHaveBeenCalledWith({ sacPerso: ['Bâtons'], perso: { poids: { duvet: 900, 'perso:Bâtons': 400 } } });
  });
  it('image : le tracé tient dans son cadre', () => {
    const pts = dansCadre([[6, 45], [6.1, 45], [6.1, 45.2]], 10, 10, 100, 100);
    expect(pts.every(([x, y]) => x >= 9.9 && x <= 110.1 && y >= 9.9 && y <= 110.1)).toBe(true);
  });
});
