import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ExportGpx from '../src/components/ExportGpx';
import Troncons from '../src/components/Troncons';
import { etapesDe } from '../src/lib/etapes';
import { gpxDe } from '../src/lib/exportGpx';
import { distance, longueur } from '../src/lib/geo';
import { lireGpx } from '../src/lib/gpx';
import { orienter, rassembler, reunir } from '../src/lib/reunir';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee, type Troncon } from '../src/types';

const { chemin } = vi.hoisted(() => ({ chemin: vi.fn() }));
vi.mock('../src/lib/sources/transports', async (vrai) => ({ ...(await vrai<object>()), cheminAPied: chemin }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

/** Tracé vers l'est, un point tous les 0,001° (79 m) ; `de` et `a` en millièmes de degré. */
const est = (de: number, a: number): Position[] => Array.from({ length: Math.abs(a - de) + 1 }, (_, i) => [6 + (de + (a > de ? i : -i)) / 1000, 45]);
const trk = (nom: string, segments: Position[][], alt?: number, heure?: string) =>
  `<trk><name>${nom}</name>${segments.map((s) => `<trkseg>${s.map(([x, y], i) => `<trkpt lat="${y}" lon="${x}">${alt === undefined ? '' : `<ele>${alt + i}</ele>`}${heure ? `<time>${heure}</time>` : ''}</trkpt>`).join('')}</trkseg>`).join('')}</trk>`;
const gpx = (...t: string[]) => `<gpx>${t.join('')}</gpx>`;
const troncon = (nom: string, ligne: Position[]): Troncon => ({ nom, ligne });

describe('fichier à plusieurs tracés', () => {
  it('garde chaque tracé, dans l’ordre du fichier, avec ses altitudes', () => {
    const t = lireGpx(gpx(trk('Jour 1', [est(0, 10)], 1000), trk('Jour 2', [est(40, 70)], 2000)), 'x');
    expect(t.troncons!.map((x) => x.nom)).toEqual(['Jour 1', 'Jour 2']);
    expect(t.troncons![0]!.altitudes![0]).toBe(1000);
    // Sans rien choisir : le plus long d'abord, comme avant.
    expect(t.morceaux[0]).toHaveLength(31);
    expect(t.altitudes![0]).toBe(2000);
  });
  it('une pause ne fait pas deux tracés', () => {
    expect(lireGpx(gpx(trk('Jour 1', [est(0, 10), est(11, 20)])), 'x').troncons).toHaveLength(1);
  });
  it('un GPX de route seule se lit aussi', () => {
    const t = lireGpx('<gpx><rte><name>R</name><rtept lat="45" lon="6"/><rtept lat="45" lon="6.01"/></rte></gpx>', 'x');
    expect(t.troncons!.map((x) => x.nom)).toEqual(['R']);
  });
  it('plusieurs fichiers : par date de marche, sinon par nom, « 10 » après « 2 »', () => {
    const lire = (nom: string, l: Position[], heure?: string) => lireGpx(gpx(trk(nom, [l], undefined, heure)), nom);
    expect(rassembler([lire('B', est(11, 20), '2026-07-02T08:00:00Z'), lire('Z', est(0, 10), '2026-07-01T08:00:00Z')]).troncons!.map((x) => x.nom)).toEqual(['Z', 'B']);
    const t = rassembler([lire('jour 10', est(22, 30)), lire('jour 1', est(0, 10)), lire('jour 2', est(11, 21))]);
    expect(t.troncons!.map((x) => x.nom)).toEqual(['jour 1', 'jour 2', 'jour 10']);
    expect(t.morceaux).toHaveLength(1); // ils se suivent : déjà réunis
  });
});

describe('réunir', () => {
  it('retourne un tracé enregistré à l’envers, le premier compris', () => {
    const [a, b] = orienter([troncon('a', est(10, 0)), troncon('b', est(30, 12))]);
    expect(a!.ligne[0]).toEqual([6, 45]);
    expect(b!.ligne.at(-1)).toEqual([6.03, 45]);
  });
  it('remplit un trou par un chemin, et le dit', async () => {
    const detour: Position[] = [[6.01, 45.001], [6.02, 45.001]];
    const r = await reunir([troncon('a', est(0, 10)), troncon('b', est(20, 30))], () => Promise.resolve(detour));
    expect(r.ligne).toContainEqual(detour[0]);
    expect(r.trous).toEqual([expect.objectContaining({ chemin: true, apres: 'a' })]);
  });
  it('sans chemin ni réseau, signale la ligne droite et sa longueur', async () => {
    const r = await reunir([troncon('a', est(0, 10)), troncon('b', est(20, 30))], () => Promise.reject(new Error('réseau')));
    expect(r.trous[0]).toMatchObject({ chemin: false, apres: 'a' });
    expect(r.trous[0]!.metres).toBeCloseTo(distance([6.01, 45], [6.02, 45]), 0);
  });
  it('refuse des tracés trop éloignés', async () => {
    await expect(reunir([troncon('a', est(0, 10)), troncon('b', est(900, 910))], () => Promise.resolve(undefined))).rejects.toThrow('plus de 15 km');
  });
  it('garde les altitudes si presque tous les points en ont', async () => {
    const avec = (n: string, l: Position[], alt: number): Troncon => ({ nom: n, ligne: l, altitudes: l.map(() => alt) });
    expect((await reunir([avec('a', est(0, 10), 5), avec('b', est(11, 20), 7)], () => Promise.resolve(undefined))).altitudes).toHaveLength(21);
    expect((await reunir([avec('a', est(0, 10), 5), troncon('b', est(11, 20))], () => Promise.resolve(undefined))).altitudes).toBeUndefined();
  });
  it('à l’écran : décocher, changer l’ordre, réunir', async () => {
    chemin.mockResolvedValue(undefined);
    const trace = lireGpx(gpx(trk('A', [est(0, 10)]), trk('B', [est(20, 30)]), trk('C', [est(50, 60)])), 'x');
    const surTrace = vi.fn();
    const setEtat = vi.fn();
    render(<Troncons trace={trace} ouvert surTrace={surTrace} setEtat={setEtat} />);
    fireEvent.click(screen.getByRole('button', { name: 'Monter C' }));
    fireEvent.click(screen.getByLabelText(/^A/));
    fireEvent.click(screen.getByRole('button', { name: 'Réunir 2 tracés' }));
    await waitFor(() => expect(surTrace).toHaveBeenCalled());
    const ligne = surTrace.mock.calls[0]![0].morceaux[0] as Position[];
    expect([ligne[0]![0], ligne.at(-1)![0]]).toEqual([6.06, 6.02]);
    expect(setEtat.mock.lastCall![0]).toContain('après « C »');
  });
});

describe('export', () => {
  const ligne = est(0, 200);
  const total = longueur(ligne);
  const rando = {
    id: 'a', nom: 'Tour', creeLe: 0, ligne, nuits: ['r'], manques: [], depart: '2027-07-10',
    profil: [{ d: 0, alt: 1000 }, { d: total, alt: 2000 }],
    pois: [
      { id: 'r', nom: 'Refuge & lac', type: 'refuge', detail: '', position: [6.1, 45], d: total / 2, ecart: 0 },
      { id: 'e', nom: 'Source', type: 'eau', detail: '', position: [6.05, 45], d: total / 4, ecart: 10 },
      { id: 'loin', nom: 'Source loin', type: 'eau', detail: '', position: [6.05, 45.01], d: total / 4, ecart: 900 },
    ],
    reperes: [{ id: 'x', type: 'bivouac', position: [6.15, 45], d: total * 0.75, ecart: 0, le: 0, note: 'Bon coin' }],
  } as unknown as Randonnee;

  it('écrit les altitudes et les relit', () => {
    const t = lireGpx(gpxDe(rando, true), 'x');
    expect(t.altitudes![0]).toBe(1000);
    expect(t.altitudes!.at(-1)).toBeCloseTo(2000, 0);
  });
  it('les lieux ajoutés ne deviennent pas des repères à la relecture', () => {
    const texte = gpxDe(rando, true);
    expect(texte).toContain('Refuge &amp; lac');
    expect(texte).not.toContain('Source loin');
    expect(lireGpx(texte, 'x').points!.map((p) => p.note)).toEqual(['Bon coin']);
    expect(gpxDe(rando, false)).not.toContain('Source');
  });
  it('sans relief connu, n’invente pas d’altitude', () => {
    expect(gpxDe({ ...rando, profil: [] }, false)).not.toContain('<ele>');
  });
  it('une étape : sa portion, ses altitudes et ses seuls repères', () => {
    const texte = gpxDe(rando, true, { nom: 'Jour 1', de: 0, a: total / 2 });
    const t = lireGpx(texte, 'x');
    expect(longueur(t.morceaux[0]!)).toBeCloseTo(total / 2, -1);
    expect(t.altitudes!.at(-1)).toBeCloseTo(1500, 0);
    expect(texte).not.toContain('Bon coin');
  });
  it('propose un fichier par étape', () => {
    render(<ExportGpx rando={rando} etapes={etapesDe(rando, REGLAGES_PAR_DEFAUT)} />);
    expect(screen.getByText('Un fichier par étape (2)')).toBeTruthy();
  });
});
