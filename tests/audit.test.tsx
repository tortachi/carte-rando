// Défauts trouvés à l'audit de décembre 2026 : données trompeuses, panneau en panne, fichiers inhabituels.
import 'fake-indexeddb/auto';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Barriere from '../src/components/Barriere';
import { useSuivi } from '../src/hooks/useSuivi';
import { avisBivouac } from '../src/lib/bivouac';
import { lireExif } from '../src/lib/exif';
import { enchainer } from '../src/lib/gareAGare';
import { ligneDe } from '../src/lib/dessin';
import { lireGpx } from '../src/lib/gpx';
import { meteoEtape } from '../src/lib/meteo';
import { controler } from '../src/lib/pret';
import { assembler, lireSauvegarde } from '../src/lib/sauvegarde';
import { sansRelief } from '../src/lib/temps';
import { REGLAGES_PAR_DEFAUT, type MeteoJour, type Position, type Randonnee } from '../src/types';

afterEach(() => vi.restoreAllMocks());
const ligne = Array.from({ length: 101 }, (_, i): Position => [6 + i * 0.001, 45]);
const rando = (x: Partial<Randonnee> = {}): Randonnee => ({ id: 'r', nom: 'R', creeLe: 1, ligne, profil: [{ d: 0, alt: 1000 }, { d: 7862, alt: 1100 }], pois: [], nuits: [], manques: [], ...x });
const jour = '2026-07-01';
const temps: MeteoJour = { date: jour, code: 1, tmin: 5, tmax: 15, pluie: 0, proba: 0, rafales: 10 };
const meteo = (...jours: MeteoJour[]) => ({ releveLe: Date.parse(`${jour}T06:00Z`), points: jours.map((j, i) => ({ d: i * 1000, alt: 1000, position: [6, 45] as Position, jours: [j] })) });

it('une prévision incomplète ne rassure pas', () => {
  const dire = (...j: MeteoJour[]) => controler(rando({ depart: jour, meteo: meteo(...j) }), REGLAGES_PAR_DEFAUT, { manquantes: 0 }, { faits: 1, nombre: 1 }, jour, Date.parse(`${jour}T07:00Z`)).find((p) => p.id === 'meteo')!;
  expect(dire(temps)).toMatchObject({ etat: 'bon', texte: 'Aucun danger annoncé.' });
  const trou = { ...temps, code: null, rafales: null, pluie: null };
  // Un seul point sans mesure suffit.
  for (const p of [dire(trou), dire(temps, trou)]) {
    expect(p.etat).toBe('attention');
    expect(p.texte).toMatch(/^Prévision incomplète pour 1 jour/);
  }
  expect(meteoEtape(meteo(temps), jour, 0, 5000)).not.toHaveProperty('incomplete');
});

it('des altitudes toutes à zéro comptent comme inconnues', () => {
  const gpx = (alt: number) => `<gpx><trk><trkseg>${ligne.map(([x, y]) => `<trkpt lat="${y}" lon="${x}"><ele>${alt}</ele></trkpt>`).join('')}</trkseg></trk></gpx>`;
  expect(lireGpx(gpx(0), 'x').altitudes).toBeUndefined();
  expect(lireGpx(gpx(12), 'x').altitudes).toHaveLength(101);
  expect([sansRelief([{ alt: 0 }, { alt: null }]), sansRelief([{ alt: 0 }, { alt: 3 }])]).toEqual([true, false]);
});

it('une photo abîmée n’empêche ni la sauvegarde, ni la restauration du reste', async () => {
  const photo = (id: string, x: object) => ({ id, rando: 'r', date: 1, legende: '', image: new Blob([id]), ...x });
  const lue = await lireSauvegarde(assembler({ creeLe: 1, reglages: REGLAGES_PAR_DEFAUT, randos: [{ rando: rando(), journal: [] }] }, [photo('un', { position: [6, 88] }), photo('deux', { date: Number.NaN }), photo('trois', { position: [6, 45] })]));
  expect(lue.contenu.photos).toHaveLength(3);
  expect(lue.contenu.photos[0]).not.toHaveProperty('position');
  expect(lue.contenu.photos[2]!.position).toEqual([6, 45]);
  expect(await lue.image(2).text()).toBe('trois');
  expect(lue.abimes).toEqual(['photos reprises sans leur lieu, leur date ou leur légende : 2']);
  expect(lireExif(new ArrayBuffer(4))).toEqual({});
});

it('un tracé de 200 000 points se met bout à bout', () => {
  const longue = Array.from({ length: 200_000 }, (_, i): Position => [6 + i * 1e-6, 45]);
  expect(enchainer([{ ligne: [[5.99, 45], [6, 45]], profil: [] }, { ligne: longue, profil: longue.map((_, d) => ({ d, alt: 1 })) }]).ligne).toHaveLength(200_001);
  expect(ligneDe({ points: [], troncons: [{ ligne: longue, droit: false }] })).toHaveLength(200_000);
});

it('la règle française de bivouac n’est pas donnée chez les voisins', () => {
  const la = (p: Position) => avisBivouac(rando({ ligne: [p, [p[0] + 0.01, p[1]]], zones: [] }), 0, REGLAGES_PAR_DEFAUT).etat;
  expect([la([7.75, 46.02]), la([-3.9, 50.6]), la([2.8, 45.5])]).toEqual(['verifier', 'verifier', 'libre']);
});

it('un panneau en panne laisse le reste, et peut être relancé', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  let casse = true;
  const Panneau = () => { if (casse) throw new Error('boum'); return <p>panneau</p>; };
  render(<><p>carte</p><Barriere partie="le guidage" secours={<p>ma position</p>}><Panneau /></Barriere></>);
  for (const t of ['carte', 'ma position', 'appeler le 112']) expect(screen.getByText(t)).toBeTruthy();
  casse = false;
  fireEvent.click(screen.getByText('Réessayer'));
  expect(screen.getByText('panneau')).toBeTruthy();
});

it('toucher la carte garde l’endroit, l’heure et le bon passage d’un aller-retour', () => {
  const retour = rando({ id: 'ar', ligne: [...ligne, ...ligne.slice(0, -1).reverse()] });
  const { result } = renderHook(() => useSuivi(retour, REGLAGES_PAR_DEFAUT));
  const toucher = (p: Position) => act(() => result.current.situerA(p));
  toucher([6.09, 45]);
  toucher([6.099, 45]);
  toucher([6.05, 45]);
  toucher([6.05, 45.1]);
  expect(result.current.touche).toMatchObject({ position: [6.05, 45.1], date: expect.any(Number) });
  const avant = result.current.d;
  toucher([6.02, 45.05]);
  expect(result.current.d).toBe(avant);
});
