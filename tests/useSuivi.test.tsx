// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PHASE_MS, useSuivi } from '../src/hooks/useSuivi';
import { texteSuivi } from '../src/lib/etat';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee } from '../src/types';

const rando: Randonnee = { id: 'r', nom: 'Essai', creeLe: 0, manques: [], ligne: [[6, 45], [6.1, 45]], profil: [], pois: [], nuits: [] };
const veilles = new Map<number, PositionCallback>();
let numero = 0;
const position = (accuracy: number) => veilles.forEach((ok) => ok({ coords: { longitude: 6.01, latitude: 45, accuracy }, timestamp: Date.now() } as GeolocationPosition));

beforeEach(() => {
  veilles.clear();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    watchPosition: (ok: PositionCallback) => { veilles.set(++numero, ok); return numero; },
    clearWatch: (n: number) => veilles.delete(n),
  } });
});
afterEach(() => { vi.useRealTimers(); });

it('s’éteint seul après la phase d’orientation, et garde la position avec son âge', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const { result, unmount } = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  act(() => result.current.demarrer());
  act(() => position(10));
  act(() => { vi.advanceTimersByTime(PHASE_MS - 1000); });
  act(() => result.current.demarrer()); // un nouvel appui prolonge, sans ouvrir un second GPS
  act(() => { vi.advanceTimersByTime(PHASE_MS - 1000); });
  expect([result.current.actif, veilles.size]).toEqual([true, 1]);
  act(() => { vi.advanceTimersByTime(2000); });
  expect([result.current.actif, veilles.size, result.current.message]).toEqual([false, 0, '']);
  expect(result.current.releve?.position).toEqual([6.01, 45]);
  expect(result.current.d).toBeGreaterThan(700);
  act(() => { vi.advanceTimersByTime(600_000); });
  expect(texteSuivi(result.current)).toMatch(/Dernière position il y a 1[24] min$/);
  // La carte touchée remplace une position devenue vieille.
  act(() => result.current.situerA([6.05, 45]));
  expect([result.current.releve, result.current.touche?.position]).toEqual([null, [6.05, 45]]);
  unmount();
});

it('dit que la position est introuvable, et s’éteint quand l’écran se cache', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const { result, unmount } = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  act(() => result.current.demarrer());
  act(() => { vi.advanceTimersByTime(PHASE_MS); });
  expect(result.current.message).toMatch(/^Position introuvable/);
  act(() => result.current.demarrer());
  const cachee = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect([result.current.actif, veilles.size]).toEqual([false, 0]);
  cachee.mockRestore();
  unmount();
});

it('ne se rallume jamais tout seul à l’ouverture', async () => {
  const premier = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  act(() => premier.result.current.demarrer());
  premier.unmount();
  const second = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  await new Promise((ok) => setTimeout(ok, 50));
  expect([second.result.current.actif, veilles.size]).toEqual([false, 0]);
  second.unmount();
});

it('aller-retour : après une longue coupure on est supposé avoir avancé, et cela se corrige', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const aller: Position[] = Array.from({ length: 51 }, (_, i) => [6 + i * 0.001, 45]);
  const r = { ...rando, id: 'ar', ligne: [...aller, ...[...aller].reverse().slice(1)] };
  const ici = (lon: number) => veilles.forEach((ok) => ok({ coords: { longitude: lon, latitude: 45, accuracy: 8 }, timestamp: Date.now() } as GeolocationPosition));
  const { result, unmount } = renderHook(() => useSuivi(r, REGLAGES_PAR_DEFAUT));
  act(() => result.current.demarrer());
  act(() => ici(6.04));
  act(() => { vi.advanceTimersByTime(PHASE_MS); });
  expect(Math.round(result.current.d / 100)).toBe(31);
  act(() => { vi.advanceTimersByTime(2 * 3_600_000); });
  act(() => result.current.demarrer());
  act(() => ici(6.02));
  expect(Math.round(result.current.d / 100)).toBe(63); // à la descente, pas revenu au km 1,6
  expect(result.current.passages!.map((x) => Math.round(x / 100))).toEqual([16, 63]);
  act(() => result.current.placer!(result.current.passages![0]!));
  expect([result.current.d, result.current.marchee.at(-1)!.d].map((x) => Math.round(x! / 100))).toEqual([16, 16]);
  // Un nouvel appui au même endroit note l'heure : la pause se voit.
  act(() => { vi.advanceTimersByTime(3_600_000); });
  act(() => result.current.demarrer());
  act(() => ici(6.02));
  expect(result.current.marchee).toHaveLength(3);
  unmount();
});

it('ne laisse pas « Hors du tracé » figé quand le signal se perd', () => {
  const releve = { position: [6, 45] as [number, number], precision: 8, date: 0, recu: 0 };
  const etat = { actif: true, hors: true, ecart: 47, message: 'Signal GPS faible : recherche en cours…', releve };
  expect(texteSuivi(etat, 900_000)).toBe('⚠ Vous étiez hors du tracé. Dernière position il y a 15 min. Signal GPS faible : recherche en cours…');
  expect(texteSuivi(etat, 10_000)).toBe('⚠ Hors du tracé : 47 m');
});
