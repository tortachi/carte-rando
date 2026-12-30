// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { REPRISE_MS, SILENCE_MS, useSuivi } from '../src/hooks/useSuivi';
import { ecrireValeur, lireValeur } from '../src/lib/db';
import { texteSuivi } from '../src/lib/etat';
import { REGLAGES_PAR_DEFAUT, type Randonnee } from '../src/types';

const rando: Randonnee = { id: 'r', nom: 'Essai', creeLe: 0, manques: [], ligne: [[6, 45], [6.1, 45]], profil: [], pois: [], nuits: [] };
const veilles = new Map<number, PositionCallback>();
let numero = 0;
const vibrer = vi.fn();
const position = (accuracy: number) => veilles.forEach((ok) => ok({ coords: { longitude: 6.01, latitude: 45, accuracy }, timestamp: Date.now() } as GeolocationPosition));

beforeEach(async () => {
  veilles.clear();
  vibrer.mockClear();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    watchPosition: (ok: PositionCallback) => { veilles.set(++numero, ok); return numero; },
    clearWatch: (n: number) => veilles.delete(n),
  } });
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrer });
  await ecrireValeur('enMarche', null);
});
afterEach(() => { vi.useRealTimers(); });

it('reprend le GPS si le téléphone a fermé l’appli en marche, pas si on l’a arrêté', async () => {
  const premier = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  act(() => premier.result.current.demarrer());
  await waitFor(async () => expect(await lireValeur('enMarche')).toMatchObject({ rando: 'r' }));
  premier.unmount();
  expect(veilles.size).toBe(0);

  const second = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  await waitFor(() => expect(second.result.current.repris).toBe(true));
  expect([second.result.current.actif, veilles.size]).toEqual([true, 1]);
  act(() => second.result.current.arreter());
  await waitFor(async () => expect(await lireValeur('enMarche')).toBeNull());
  second.unmount();

  await ecrireValeur('enMarche', { rando: 'r', date: Date.now() - REPRISE_MS - 1000 });
  const troisieme = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  await new Promise((ok) => setTimeout(ok, 50));
  expect(troisieme.result.current.actif).toBe(false);
  troisieme.unmount();
});

it('prévient une fois quand le GPS se tait, et le relance ; un relevé flou ne rassure pas', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  const { result, unmount } = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  act(() => result.current.demarrer());
  act(() => position(10));
  const avant = numero;
  act(() => { vi.advanceTimersByTime(SILENCE_MS - 60_000); position(500); });
  expect(vibrer).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(SILENCE_MS); });
  expect([vibrer.mock.calls.length, numero > avant, veilles.size]).toEqual([1, true, 1]);
  act(() => position(10));
  act(() => { vi.advanceTimersByTime(SILENCE_MS + 30_000); });
  expect(vibrer).toHaveBeenCalledTimes(2);
  unmount();
});

it('ne sonne pas au réveil d’un téléphone endormi, mais relance le GPS', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  const { result, unmount } = renderHook(() => useSuivi(rando, REGLAGES_PAR_DEFAUT));
  act(() => result.current.demarrer());
  const avant = numero;
  vi.setSystemTime(Date.now() + 3_600_000);
  act(() => { vi.advanceTimersByTime(30_000); });
  expect([vibrer.mock.calls.length, numero]).toEqual([0, avant + 1]);
  unmount();
});

it('ne laisse pas « Hors du tracé » figé quand le signal se perd', () => {
  const releve = { position: [6, 45] as [number, number], precision: 8, date: 0, recu: 0 };
  const etat = { actif: true, hors: true, ecart: 47, message: 'Signal GPS faible : recherche en cours…', releve };
  expect(texteSuivi(etat, 900_000)).toBe('⚠ Vous étiez hors du tracé. Dernière position reçue il y a 15 min');
  expect(texteSuivi(etat, 10_000)).toBe('⚠ Hors du tracé : 47 m');
});
