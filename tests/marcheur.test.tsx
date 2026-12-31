// Compléments pour le marcheur : meilleur jour, chaleur, agenda, UTM, QR, listes de sac, demi-tour, secours.
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SecoursPlus from '../src/components/SecoursPlus';
import ListesSac from '../src/components/ListesSac';
import { ecrireAgenda, plier } from '../src/lib/agenda';
import { departAuFrais } from '../src/lib/chaleur';
import * as db from '../src/lib/db';
import { dupliquer } from '../src/lib/dupliquer';
import { heureDemiTour } from '../src/lib/marche';
import { meilleursDeparts } from '../src/lib/meilleurJour';
import { ecrirePartage, lireFiche } from '../src/lib/partage';
import { lireDivers, reunirDivers } from '../src/lib/divers';
import { qr } from '../src/lib/qr';
import { lireSauvegarde, restaurer, sauvegarder } from '../src/lib/sauvegarde';
import { direUtm, enUtm } from '../src/lib/utm';
import { REGLAGES_PAR_DEFAUT, type MeteoJour, type Position, type Randonnee } from '../src/types';

const est = (n: number): Position[] => Array.from({ length: n }, (_, i) => [6 + i * 0.001, 45]);
const rando = (plus: Partial<Randonnee> = {}): Randonnee => ({ id: 'r', nom: 'Essai', creeLe: 0, ligne: est(100), profil: [{ d: 0, alt: 1000 }, { d: 7800, alt: 1000 }], pois: [], nuits: [], manques: [], ...plus });
const jour = (date: string, plus: Partial<MeteoJour> = {}): MeteoJour => ({ date, code: 1, tmin: 5, tmax: 18, pluie: 0, proba: 0, rafales: 10, ...plus });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('ciel', () => {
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
  it('anciennes saisies : gardées, jamais partagées, pas copiées', () => {
    const r = rando({ perso, depart: '2027-07-01', reservations: [] });
    expect(lireFiche(JSON.parse(JSON.stringify(r)), 'r').perso).toEqual(perso);
    expect(ecrirePartage(r)).not.toContain('Train');
    const c = dupliquer(r, 5);
    expect([c.id === r.id, c.depart, c.reservations, c.perso]).toEqual([false, undefined, undefined, undefined]);
  });
  it('fiche et listes : valeurs abîmées ignorées, ce téléphone l’emporte', () => {
    expect(lireDivers({ fiche: { nom: 'A', groupe: 3 }, modelesSac: [{ nom: 'x', affaires: ['Duvet', 4] }, 5] })).toEqual({ fiche: { nom: 'A' }, modelesSac: [{ nom: 'x', affaires: ['Duvet'] }] });
    expect(reunirDivers({ fiche: { nom: 'A' } }, { fiche: { nom: 'B', groupe: 'O+' } })).toEqual({ fiche: { nom: 'A', groupe: 'O+' } });
  });
  it('dans la sauvegarde', async () => {
    await db.enregistrerRandonnee(rando({ perso }));
    await db.ecrireValeur('divers', { fiche: { nom: 'A' } });
    const { fichier } = await sauvegarder();
    expect((await lireSauvegarde(fichier)).contenu).toMatchObject({ divers: { fiche: { nom: 'A' } }, randos: [{ rando: { perso } }] });
    await db.ecrireValeur('divers', undefined);
    await restaurer(fichier);
    expect(await db.lireValeur('divers')).toEqual({ fiche: { nom: 'A' } });
  });
});

describe('en marche', () => {
  it('demi-tour avant la nuit', () => {
    const t = heureDemiTour(rando().profil, 6000, [6, 45], { vitesseKmh: 3, monteeMh: 400 }, new Date('2027-06-21T10:00:00Z'))!;
    expect(t.heures).toBeCloseTo(2, 1);
    expect(t.limite.toISOString().slice(0, 13)).toMatch(/2027-06-21T(16|17)/); // coucher vers 19 h 20 TU, moins 2 h 30
  });
});

describe('écrans', () => {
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
  it('sac : une liste gardée se reprend ailleurs', async () => {
    await db.ecrireValeur('divers', { modelesSac: [{ nom: 'Été', affaires: ['Duvet', 'Bâtons'] }] });
    const surModifier = vi.fn();
    render(<ListesSac rando={rando()} affaires={[{ id: 'duvet', nom: 'Duvet' }]} prets={[]} surModifier={surModifier} />);
    fireEvent.click(await screen.findByText('Reprendre'));
    expect(surModifier).toHaveBeenCalledWith({ sacPerso: ['Bâtons'] });
  });
});
