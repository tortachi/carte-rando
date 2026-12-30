import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MesGr, { AvancementGr } from '../src/components/MesGr';
import { ajouterAuJournal, enregistrerRandonnee, supprimerRandonnee } from '../src/lib/db';
import { longueur } from '../src/lib/geo';
import { compter, couvrir, direAvancement, lireMesGr, ouvrirSuivi, reste, reunirGr, suite, unir, type GrSuivi } from '../src/lib/mesGr';
import { listerAJour, listerGr } from '../src/lib/suiviGr';
import type { Position } from '../src/types';

const M = 111_195 * Math.cos((45 * Math.PI) / 180);
const a = (km: number, nord = 0): Position => [6 + (km * 1000) / M, 45 + nord / 111_195];
const trajet = (de: number, vers: number, nord = 0, pas = 0.05): Position[] => Array.from({ length: Math.round(Math.abs(vers - de) / pas) + 1 }, (_, i) => a(de + Math.sign(vers - de) * i * pas, nord));
const ligne = [a(0), a(50), a(100)];
const total = longueur(ligne);
const km = (l: [number, number][]) => l.map((m) => m.map((x) => Math.round(x / 1000)));
const gr = { id: '42', source: 'waymarked' as const, nom: 'GR 999' };
afterEach(cleanup);

describe('GR en plusieurs fois', () => {
  it('reconnaît la trace marchée à côté du tracé, dans les deux sens, et laisse les croisements', () => {
    expect(km(couvrir(ligne, total, trajet(10, 30, 80)).fait)).toEqual([[10, 30]]);
    expect(km(couvrir(ligne, total, trajet(30, 10, 80)).fait)).toEqual([[10, 30]]);
    expect(couvrir(ligne, total, Array.from({ length: 41 }, (_, i) => a(20, (i - 20) * 50))).fait).toEqual([]);
    expect(couvrir(ligne, total, trajet(10, 30, 400)).fait).toEqual([]);
  });
  it('ne compte pas ce que le GPS n’a pas vu : un trajet en car reste à marcher', () => {
    expect(km(couvrir(ligne, total, [...trajet(0, 10), ...trajet(25, 40)]).fait)).toEqual([[0, 10], [25, 40]]);
  });
  it('propose la suite dans le sens de la marche', () => {
    const s = ouvrirSuivi(undefined, gr, ligne, total);
    const j = (l: Position[], date: number) => l.map((p, i) => ({ rando: 'x', date: date + i, position: p, precision: 5 }));
    const aller = compter(s, [j(trajet(20, 40), 1000)]);
    expect(suite(aller)).toMatchObject({ de: expect.closeTo(40_000, -3), a: expect.closeTo(100_000, -3), inverse: false });
    const retour = compter(s, [j(trajet(40, 20), 1000)]);
    expect(suite(retour)).toMatchObject({ de: 0, a: expect.closeTo(20_000, -3), inverse: true });
    const fini = { ...s, fait: [[0, total]] as [number, number][] };
    expect([suite(fini), reste(fini), direAvancement(fini)]).toEqual([null, [], 'terminé, 100 km']);
    expect(direAvancement(aller)).toBe('20 km sur 100 (20 %)');
    expect(unir([[5, 9], [0, 6], [500, 600]])).toEqual([[0, 9], [500, 600]]);
  });
  it('remet à sa place ce qui était fait quand le tracé officiel a changé', () => {
    const avant: GrSuivi = { ...ouvrirSuivi(undefined, gr, ligne, total), fait: [[40_000, 60_000]] };
    const rallonge = [a(-3), ...ligne];
    expect(km(ouvrirSuivi(avant, gr, rallonge, longueur(rallonge)).fait)).toEqual([[43, 63]]);
  });
  it('relit une liste abîmée sans perdre le reste', () => {
    const bon = ouvrirSuivi(undefined, gr, ligne, total);
    expect(lireMesGr([bon, { id: 'x' }, null, { ...bon, id: '../x' }]).map((s) => s.id)).toEqual(['42']);
    expect(lireMesGr('n’importe quoi')).toEqual([]);
  });
  it('réunit deux téléphones sans rien perdre', () => {
    const s = ouvrirSuivi(undefined, gr, ligne, total);
    const r = reunirGr([{ ...s, fait: [[0, 10_000]] }], [{ ...s, fait: [[50_000, 60_000]] }, { ...s, id: '43' }]);
    expect(r.map((x) => [x.id, km(x.fait)])).toEqual([['42', [[0, 10], [50, 60]]], ['43', []]]);
  });
  it('se note sur la fiche, avance avec les traces, et survit au retrait de la rando', async () => {
    const surChoisir = vi.fn();
    const { unmount } = render(<AvancementGr gr={gr} ligne={ligne} total={total} reprendre={false} surChoisir={surChoisir} />);
    await screen.findByText('Vous en avez déjà marché une partie ?');
    expect(await listerGr()).toEqual([]); // regarder un GR ne suffit pas à le suivre
    fireEvent.change(screen.getByLabelText('Marché du km'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('jusqu’au km'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await screen.findByText('Déjà marché : 10 km sur 100 (10 %)');
    fireEvent.click(screen.getByRole('button', { name: 'Choisir du km 10 au km 100' }));
    expect(surChoisir).toHaveBeenCalledWith(10_000, total, false);
    await waitFor(async () => expect(await listerGr()).toHaveLength(1));
    unmount();

    await enregistrerRandonnee({ id: 'r', nom: 'Étape', creeLe: 1, ligne: [a(10), a(30)], profil: [], pois: [], nuits: [], manques: [] });
    let date = 5000;
    for (const position of trajet(10, 30, 20, 0.1)) await ajouterAuJournal({ rando: 'r', date: date++, position, precision: 5 });
    expect(km((await listerAJour())[0]!.fait)).toEqual([[0, 30]]);
    await supprimerRandonnee('r');

    const surOuvrir = vi.fn();
    render(<MesGr surOuvrir={surOuvrir} />);
    await screen.findByText('30 km sur 100 (30 %)');
    fireEvent.click(screen.getByRole('button', { name: 'Préparer la suite' }));
    expect(surOuvrir).toHaveBeenCalledWith(expect.objectContaining({ id: '42', source: 'waymarked' }));
    cleanup();
    render(<AvancementGr gr={gr} ligne={ligne} total={total} reprendre surChoisir={surChoisir} />);
    await waitFor(() => expect(surChoisir).toHaveBeenLastCalledWith(expect.closeTo(30_000, -3), total, false));
    // Retiré à la main, un morceau ne revient pas avec les anciennes traces.
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer du km 0 au km 30' }));
    await waitFor(async () => expect((await listerGr())[0]!.fait).toEqual([]));
    await enregistrerRandonnee({ id: 'r', nom: 'Étape', creeLe: 1, ligne: [a(10), a(30)], profil: [], pois: [], nuits: [], manques: [] });
    let ancien = 5000;
    for (const position of trajet(10, 30, 20, 0.1)) await ajouterAuJournal({ rando: 'r', date: ancien++, position, precision: 5 });
    expect((await listerAJour())[0]!.fait).toEqual([]);
  });
});
