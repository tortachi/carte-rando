// Défauts trouvés à l'audit de décembre 2026 : données trompeuses, panneau en panne, fichiers inhabituels.
import 'fake-indexeddb/auto';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, afterEach, expect, it, vi } from 'vitest';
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
import { etapesDe, proposerNuits } from '../src/lib/etapes';
import { preparerSac } from '../src/lib/sac';
import { arriveeSansJour, sansRelief, soleil } from '../src/lib/temps';
import { lireCouche, type Emprise } from '../src/lib/sources/bdtopo';
import { replis } from '../src/lib/secours';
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

it('un refuge à l’écart coûte le détour', () => {
  const plat = [{ d: 0, alt: 100 }, { d: 9000, alt: 100 }];
  const refuge = (ecart: number) => ({ id: 'a', nom: 'A', type: 'refuge' as const, detail: 'gîte', position: [6, 45] as Position, d: 4000, ecart });
  const heures = (ecart: number) => replis([refuge(ecart)], plat, 1000, 9000, REGLAGES_PAR_DEFAUT).find((r) => r.poi)!;
  expect(heures(900).heures - heures(0).heures).toBeCloseTo(0.9 / REGLAGES_PAR_DEFAUT.vitesseKmh);
  expect([heures(900).metres, heures(30).metres]).toEqual([3900, 3000]);
});

it('une arrivée de nuit est signalée aussi après minuit', () => {
  const ici: Position = [6.9, 45.47];
  const midi = new Date('2026-12-30T12:00:00Z');
  const { lever, coucher } = soleil(ici, midi)!;
  const dans = (t: Date, h: number) => new Date(t.getTime() + h * 3_600_000);
  expect(arriveeSansJour(ici, dans(lever, -2), dans(lever, -4))).toContain('avant le lever');
  expect(arriveeSansJour(ici, dans(lever, 1), dans(lever, -4))).toBeNull();
  expect(arriveeSansJour(ici, dans(coucher, 1), midi)).toContain('après le coucher');
});

it('une réponse de l’IGN coupée au maximum est redemandée par morceaux', async () => {
  // 7 000 objets sur une ligne, dont un à cheval sur les deux moitiés.
  const objets = Array.from({ length: 7000 }, (_, i) => ({ x: 6 + i / 7000, id: `T${i}` }));
  const appels = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const [o, s, e] = /BBOX\(geometrie,([^']+),'/.exec(new URL(String(url)).searchParams.get('CQL_FILTER')!)![1]!.split(',').map(Number) as Emprise;
    const features = s > 45 ? [] : objets.filter(({ x }) => x >= o - 0.001 && x <= e + 0.001).slice(0, 5000).map(({ id }) => ({ properties: { cleabs: id }, geometry: null }));
    return new Response(JSON.stringify({ features }));
  });
  expect(await lireCouche('troncon_de_route', [6, 45, 7, 45.1])).toHaveLength(7000);
  expect(appels).toHaveBeenCalledTimes(5);
  appels.mockImplementation(async () => new Response(JSON.stringify({ features: objets.slice(0, 5000).map(({ id }) => ({ properties: { cleabs: id }, geometry: null })) })));
  await expect(lireCouche('x', [6, 45, 6.004, 45.004])).rejects.toThrow('incomplète');
});

describe('étapes et refuges à l’écart', () => {
  const refuge = (id: string, d: number, ecart: number) => ({ id, nom: id, type: 'refuge' as const, detail: 'gîte', position: [6, 45] as Position, d, ecart });
  const ligne: Position[] = [[6, 45], [6, 45.27]]; // 30 km environ
  const base = { id: 'r', nom: 'R', creeLe: 0, ligne, profil: [], pois: [refuge('A', 10_000, 800), refuge('B', 20_000, 0)], manques: [], depart: '2026-07-01' };
  const { vitesseKmh } = REGLAGES_PAR_DEFAUT;

  it('le détour compte à l’aller le soir et au retour le matin, pas un jour de repos', () => {
    const e = etapesDe({ ...base, nuits: ['A', 'A', 'B'] } as unknown as Randonnee, REGLAGES_PAR_DEFAUT);
    expect(e.map((x) => x.detour)).toEqual([800, 0, 800, 0]);
    expect(e.map((x) => Math.round(x.temps.metres)).slice(0, 3)).toEqual([10_800, 0, 10_800]);
    expect(e[0]!.temps.heures).toBeCloseTo(10.8 / vitesseKmh);
  });

  it('la proposition ne dépasse pas la journée à cause d’un détour ignoré', () => {
    const r = { ...REGLAGES_PAR_DEFAUT, heuresParJour: 10.4 / vitesseKmh };
    const pois = (ecart: number) => [refuge('avant', 9500, 0), refuge('loin', 10_000, ecart)];
    expect(proposerNuits([], pois(0), 20_400, r).nuits).toEqual(['loin']);
    expect(proposerNuits([], [refuge('avant', 9900, 0), refuge('loin', 10_000, 800)], 20_300, r)).toEqual({ nuits: ['avant'], depasse: false });
  });

  it('comme une recherche complète, sur des cas tirés au hasard', () => {
    let graine = 7;
    const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
    const r = { ...REGLAGES_PAR_DEFAUT, heuresParJour: 5 };
    for (let k = 0; k < 300; k++) {
      const total = 30_000 + hasard() * 40_000;
      const pois = Array.from({ length: 7 }, (_, i) => refuge(`p${i}`, 500 + hasard() * (total - 1000), hasard() * 1000)).sort((a, b) => a.d - b.d);
      const cout = (nuits: string[]) => {
        const p = [{ d: 0, ecart: 0 }, ...pois.filter((x) => nuits.includes(x.id)), { d: total, ecart: 0 }];
        const m = (e: number) => (e > 50 ? e : 0);
        return p.slice(1).reduce((s, x, i) => s + Math.max(0, (x.d - p[i]!.d + m(x.ecart) + m(p[i]!.ecart)) / 1000 / vitesseKmh - 5), 0);
      };
      const mieux = Math.min(...Array.from({ length: 128 }, (_, b) => cout(pois.filter((_x, i) => b & (1 << i)).map((x) => x.id))));
      expect(cout(proposerNuits([], pois, total, r).nuits)).toBeCloseTo(mieux, 6);
    }
  });

  it('le sac suit la saison du pays : pas de matériel de neige à La Réunion en décembre', () => {
    const sac = (lat: number) => preparerSac({ ...base, ligne: [[55.5, lat], [55.5, lat + 0.1]], profil: [{ d: 0, alt: 1000 }, { d: 11_000, alt: 3000 }], nuits: [], pois: [], depart: '2026-12-20' } as unknown as Randonnee, REGLAGES_PAR_DEFAUT)
      .rayons.flatMap((x) => x.affaires.map((a) => a.id));
    expect(sac(-21.1)).not.toContain('avalanche');
    expect(sac(45)).toContain('avalanche');
  });
});
