import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Profil from '../src/components/Profil';
import Ranger from '../src/components/Ranger';
import { faireBilan } from '../src/lib/bilan';
import { journees } from '../src/lib/carnet';
import * as db from '../src/lib/db';
import { etiquettesDe, versJournal } from '../src/lib/dejaMarchee';
import { alleger, lireEnsemble } from '../src/lib/ensemble';
import { texteSuivi } from '../src/lib/etat';
import { longueur } from '../src/lib/geo';
import { lireGpx } from '../src/lib/gpx';
import { direMesure } from '../src/lib/mesure';
import { ecrirePartage, lireFiche } from '../src/lib/partage';
import { versOu } from '../src/lib/pentes';
import { penteA, portionsRaides } from '../src/lib/profil';
import { rassembler, reunir } from '../src/lib/reunir';
import type { Position, Randonnee } from '../src/types';

afterEach(cleanup);
const T0 = Date.parse('2025-07-10T08:00:00Z');
/** Vers l'est, un point tous les 7,9 m, un par 10 s. */
const est = (de: number, n: number): Position[] => Array.from({ length: n }, (_, i) => [6 + (de + i) / 10_000, 45]);
const gpx = (nom: string, l: Position[], t0?: number) => lireGpx(`<gpx><trk><name>${nom}</name><trkseg>${l.map(([x, y], i) => `<trkpt lat="${y}" lon="${x}"><ele>${1000 + i}</ele>${t0 === undefined ? '' : `<time>${new Date(t0 + i * 10_000).toISOString()}</time>`}</trkpt>`).join('')}</trkseg></trk></gpx>`, nom);
const rando = (id: string, ligne: Position[], plus: Partial<Randonnee> = {}): Randonnee => ({ id, nom: id, creeLe: 0, ligne, profil: [], pois: [], nuits: [], manques: [], ...plus });

describe('direction du tracé', () => {
  it('se dit en français', () => {
    expect([0, 45, 90, 225, 270, 359].map(versOu)).toEqual(['au nord', 'au nord-est', 'à l’est', 'au sud-ouest', 'à l’ouest', 'au nord']);
    const suivi = { actif: true, hors: true, ecart: 80, message: '', releve: null };
    expect(texteSuivi({ ...suivi, cap: 45 })).toBe('⚠ Hors du tracé : 80 m, au nord-est');
    expect(texteSuivi({ ...suivi, cap: null })).toBe('⚠ Hors du tracé : 80 m');
  });
});

describe('profil', () => {
  // 1 km plat, 1 km à 20 %, 1 km de descente à 40 %.
  const profil = [{ d: 0, alt: 1000 }, { d: 1000, alt: 1000 }, { d: 2000, alt: 1200 }, { d: 3000, alt: 800 }];
  it('donne la pente et colore les portions raides, montée ou descente', () => {
    expect(penteA(profil, 1500)).toBeCloseTo(20);
    expect(penteA(profil, 2500)).toBeCloseTo(-40);
    expect(penteA([{ d: 0, alt: null }, { d: 100, alt: 5 }], 50)).toBeNull();
    expect(portionsRaides(profil).map((p) => [Math.round(p.de), Math.round(p.a), p.raideur])).toEqual([[1000, 2000, 1], [2000, 3000, 3]]);
  });
  it('se lit au clavier, et s’efface avec l’écran', () => {
    const surPoint = vi.fn();
    const { unmount } = render(<Profil profil={profil} position={1470} surPoint={surPoint} />);
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowRight' });
    expect(screen.getByText('Km 1,5 : 1100 m, monte à 20 %')).toBeTruthy();
    expect(surPoint).toHaveBeenLastCalledWith(1500);
    unmount();
    expect(surPoint).toHaveBeenLastCalledWith(null);
  });
  it('imprimé, il reste une simple image', () => {
    render(<Profil profil={profil} />);
    expect(screen.queryByRole('slider')).toBeNull();
  });
});

describe('mesurer', () => {
  const [a, b, c]: Position[] = [[6, 45], [6.01, 45], [6.01, 45.01]];
  it('depuis ma position, puis de point en point', () => {
    expect(direMesure([b!], [1200], a!)).toEqual(['Altitude : 1200 m environ', 'De ma position : 785 m, à l’est']);
    expect(direMesure([a!, b!, c!], [1000, 1200, 1100], null)).toEqual(['Altitude : 1100 m environ', 'Du point précédent : 1,1 km, au nord, − 100 m', 'En tout : 1,9 km']);
  });
  it('n’invente pas d’altitude', () => {
    expect(direMesure([a!], [null], null)).toEqual(['Altitude inconnue ici']);
    expect(direMesure([a!, b!], [null, 5], null)[1]).toBe('Du point précédent : 785 m, à l’est');
  });
});

describe('rando déjà marchée', () => {
  it('garde l’heure de chaque point ; un parcours préparé n’en a pas', () => {
    expect(gpx('A', est(0, 50), T0).heures![49]).toBe(T0 + 490_000);
    expect(gpx('A', est(0, 50)).heures).toBeUndefined();
    // Même heure partout : écrite par un logiciel, pas par une marche.
    const l = est(0, 50).map(([x, y]) => `<trkpt lat="${y}" lon="${x}"><time>2025-07-10T08:00:00Z</time></trkpt>`).join('');
    expect(lireGpx(`<gpx><trk><trkseg>${l}</trkseg></trk></gpx>`, 'x').heures).toBeUndefined();
  });
  it('un aller-retour garde deux heures au même endroit', () => {
    const aller = est(0, 100);
    const h = gpx('A', [...aller, ...aller.slice(0, -1).reverse()], T0).heures!;
    expect([h[0], h.at(-1)]).toEqual([T0, T0 + 198 * 10_000]);
  });
  it('compte dans les chiffres, à sa date, avec son temps et sa montée', () => {
    const t = gpx('A', est(0, 201), T0);
    const ligne = t.morceaux[0]!;
    const total = longueur(ligne);
    const points = versJournal('r', ligne, t.heures!, 0, total);
    expect(points.length).toBeLessThan(ligne.length); // un point tous les 10 m au moins
    const jours = journees(points, [{ d: 0, alt: 1000 }, { d: total, alt: 1200 }]);
    expect(jours).toHaveLength(1);
    expect(jours[0]!.date).toBe('2025-07-10');
    expect(jours[0]!.plus).toBeGreaterThan(190); // le filtre du bruit perd la dernière marche
    expect(jours[0]!.metres).toBeCloseTo(total, -1);
    expect(jours[0]!.heures).toBeCloseTo(2000 / 3600, 2);
    expect(faireBilan([{ id: 'r', nom: 'A', jours }])!.annees[0]).toMatchObject({ annee: '2025', randos: 1 });
  });
  it('la portion choisie seulement', () => {
    const t = gpx('A', est(0, 201), T0);
    const points = versJournal('r', t.morceaux[0]!, t.heures!, 500, 1000);
    expect(points[0]!.d).toBeLessThan(10);
    expect(points.at(-1)!.d).toBeLessThanOrEqual(500);
  });
  it('plusieurs jours réunis gardent leurs heures, sauf sur les raccords', async () => {
    const jours = rassembler([gpx('2', est(400, 100), T0 + 86_400_000), gpx('1', est(0, 100), T0)]);
    const r = await reunir(jours.troncons!, () => Promise.resolve([[6.02, 45]]));
    expect(r.heures!.filter((h) => h === null)).toHaveLength(1);
    expect(new Set(versJournal('r', r.ligne, r.heures!, 0, 1e6).map((p) => new Date(p.date).toISOString().slice(0, 10)))).toEqual(new Set(['2025-07-10', '2025-07-11']));
  });
});

describe('ranger', () => {
  it('renomme, ajoute et retire une étiquette', () => {
    const surModifier = vi.fn();
    render(<Ranger rando={rando('Tour', est(0, 2), { etiquettes: ['Faite'] })} randos={[]} surModifier={surModifier} />);
    fireEvent.click(screen.getByRole('button', { name: 'Renommer ou ranger' }));
    fireEvent.click(screen.getByRole('button', { name: 'Avec enfants' }));
    expect(surModifier).toHaveBeenLastCalledWith({ etiquettes: ['Faite', 'Avec enfants'] });
    fireEvent.click(screen.getByRole('button', { name: 'Faite' }));
    expect(surModifier).toHaveBeenLastCalledWith({ etiquettes: [] });
    fireEvent.change(screen.getByLabelText('Nom de la rando'), { target: { value: ' Tour du lac ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Renommer' }));
    expect(surModifier).toHaveBeenLastCalledWith({ nom: 'Tour du lac' });
  });
  it('les étiquettes se sauvegardent, mais ne se partagent pas', () => {
    const r = rando('r', est(0, 2), { etiquettes: ['Belle-mère', 'Faite'] });
    expect(lireFiche(JSON.parse(JSON.stringify(r)), 'r').etiquettes).toEqual(['Belle-mère', 'Faite']);
    expect(ecrirePartage(r)).not.toContain('Belle-mère');
    expect(etiquettesDe([r])).toEqual(['Faite', 'Belle-mère']);
  });
});

describe('toutes sur la carte', () => {
  it('la trace marchée, sinon le parcours ; une rando abîmée n’empêche pas les autres', async () => {
    const ligne = est(0, 200);
    await db.remplirJournal(ligne.map((position, i) => ({ rando: 'a', date: T0 + i * 1000, position, precision: 5 })));
    const vues = await lireEnsemble([rando('a', est(0, 300)), rando('b', est(0, 300)), rando('c', [] as Position[])]);
    expect(vues.map((v) => [v.id, v.marchee])).toEqual([['a', true], ['b', false]]);
    expect(vues[0]!.lignes[0]!.at(-1)).toEqual(ligne.at(-1));
    expect(vues[0]!.lignes[0]!.length).toBeLessThan(40);
  });
  it('allège sans perdre les bouts', () => {
    const l = est(0, 100);
    const a = alleger(l, 50);
    expect([a[0], a.at(-1)]).toEqual([l[0], l[99]]);
  });
});
