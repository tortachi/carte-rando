// Régressions de la phase de stabilisation : données abîmées, fichiers démesurés, erreurs visibles, écran allumé.
import 'fake-indexeddb/auto';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Barriere from '../src/components/Barriere';
import { useEcranAllume } from '../src/hooks/useEcranAllume';
import * as db from '../src/lib/db';
import { creerDetecteur } from '../src/lib/gps';
import { lireGpx } from '../src/lib/gpx';
import { lireErreurs, noter, texteErreurs, viderErreurs } from '../src/lib/erreurs';
import { assainir, lirePartage } from '../src/lib/partage';
import { demanderSansRando, sansRando } from '../src/lib/relance';
import { garderReserve } from '../src/lib/reserve';
import { versPoi } from '../src/lib/sources/refuges';
import type { PoiSurTrace, Position, Randonnee } from '../src/types';

const poi = (id: string, plus = {}): PoiSurTrace => ({ id, nom: `Refuge ${id}`, type: 'refuge', detail: 'cabane', position: [6.05, 45], d: 100, ecart: 5, ...plus });
const rando = (plus: Partial<Randonnee> = {}): Randonnee => ({ id: 'r', nom: 'Essai', creeLe: 1, ligne: [[6, 45], [6.1, 45]], profil: [], pois: [], nuits: [], manques: [], ...plus });
const abime = { ...poi('2'), nom: undefined } as unknown as PoiSurTrace;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('retire seulement ce qui est abîmé, et garde cartes, pentes et le reste', () => {
  const saine = rando({ pois: [poi('1')], cartes: true });
  expect(assainir(saine)).toBe(saine);
  const r = assainir(rando({ pois: [poi('1'), abime], nuits: ['1', '2'], cartes: true, meteo: { releveLe: 'hier' } as never }))!;
  expect([r.pois.map((p) => p.id), r.nuits, r.cartes, r.meteo]).toEqual([['1'], ['1'], true, undefined]);
  expect(assainir(rando({ ligne: [[6, 45]] }))).toBeNull();
});
it('n’enregistre jamais une donnée abîmée venue d’un service', async () => {
  expect((await db.enregistrerRandonnee(rando({ pois: [poi('1'), abime] }))).pois).toHaveLength(1);
  expect((await db.modifierRandonnee('r', () => ({ pois: [abime, poi('3')] })))!.pois.map((p) => p.id)).toEqual(['3']);
  expect((await db.lireRandonnee('r'))!.pois.map((p) => p.id)).toEqual(['3']);
});
it('nomme un refuge reçu sans nom', () => {
  expect(versPoi({ id: 1, geometry: { coordinates: [6, 45] }, properties: { nom: null as never } }).nom).toBe('Sans nom');
});
it('refuse un tracé démesuré ou près des pôles', () => {
  const partage = (ligne: Position[]) => JSON.stringify({ format: 'carte-rando', version: 1, rando: { nom: 'x', ligne, profil: [], pois: [], nuits: [], manques: [] } });
  expect(() => lirePartage(partage(Array.from({ length: 200 }, (_, i) => [i % 2 ? 170 : -170, i / 4])))).toThrow();
  expect(lirePartage(partage([[6, 45], [7, 45]])).ligne).toHaveLength(2);
  expect(() => lireGpx('<gpx><trk><trkseg><trkpt lat="89.99" lon="2"/><trkpt lat="90" lon="2"/></trkseg></trk></gpx>', 'x')).toThrow();
});
it('écran de panne : relancer, ou revenir à la liste sans rouvrir la rando', () => {
  const recharger = vi.fn();
  vi.stubGlobal('location', { reload: recharger });
  const Casse = () => { throw new Error('boum'); };
  render(<Barriere><Casse /></Barriere>);
  expect(lireErreurs().at(-1)!.texte).toContain('boum');
  fireEvent.click(screen.getByText('Revenir à mes randos'));
  expect(recharger).toHaveBeenCalled();
  expect([sansRando(), sansRando()]).toEqual([true, false]);
  demanderSansRando();
  expect(sansRando()).toBe(true);
});
it('journal d’erreurs : borné, sans doublon ni adresse détaillée, muet pour une simple coupure de réseau', () => {
  for (let i = 0; i < 80; i++) noter('essai', new Error(`n° ${i}`));
  noter('essai', new Error('même')); noter('essai', new Error('même'));
  expect(lireErreurs()).toHaveLength(50);
  expect(lireErreurs().at(-1)!.fois).toBe(2);
  noter('carte', new Error('échec https://exemple.fr/a?lat=45.123987&lon=6.5'));
  expect(texteErreurs()).toContain('https://exemple.fr/a');
  expect(texteErreurs()).not.toContain('45.123987');
  viderErreurs();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  noter('carte', new TypeError('Failed to fetch'));
  expect(lireErreurs()).toEqual([]);
});
it('applique un nouveau seuil d’alerte sans redémarrer le GPS', () => {
  let seuil = 30;
  const detecter = creerDetecteur(() => seuil);
  seuil = 100;
  detecter(60, 5);
  expect(detecter(60, 5)).toMatchObject({ hors: false, seuil: 100 });
});
it('redemande l’écran allumé quand le système l’a repris', async () => {
  vi.useFakeTimers();
  const verrous: { released: boolean; release: () => Promise<void> }[] = [];
  const request = vi.fn(async () => { const v = { released: false, release: async () => { v.released = true; } }; verrous.push(v); return v; });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
  const { unmount } = renderHook(() => useEcranAllume(true));
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(request).toHaveBeenCalledTimes(1);
  verrous[0]!.released = true;
  await act(() => vi.advanceTimersByTimeAsync(31_000));
  expect(request).toHaveBeenCalledTimes(2);
  unmount();
  await vi.advanceTimersByTimeAsync(60_000);
  expect([request.mock.calls.length, verrous[1]!.released]).toEqual([2, true]);
});
it('réserve de place : un worker muet ne bloque pas le téléchargement', async () => {
  vi.useFakeTimers();
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class { postMessage() {} terminate = terminate; });
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { getDirectory: async () => ({ removeEntry: async () => {} }) } });
  let reserve: Awaited<ReturnType<typeof garderReserve>> | undefined;
  void garderReserve().then((r) => { reserve = r; });
  await vi.advanceTimersByTimeAsync(20_000);
  expect(reserve?.tenue).toBe(true);
  await reserve!.rendre();
  expect(terminate).toHaveBeenCalled();
});
