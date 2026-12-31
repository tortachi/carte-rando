import { afterEach, describe, expect, it, vi } from 'vitest';
import { demanderTuile } from '../src/lib/demander';
import { lireAdressePlan } from '../src/lib/espagne';
import { FOND_EN_LIGNE, FOND_MARCHE, fondPour } from '../src/lib/fonds';
import { imageSuisse, relaisSuisse } from '../src/lib/suisse';
import { provenance } from '../src/lib/lieux';
import { adoucir, courbe, ecartCourbes } from '../src/lib/planMonde';
import { toutLeLong } from '../src/lib/sources/commerces';
import { decoder, interpoler, memoire } from '../src/lib/sources/terrarium';
import { cleTuile, tuileDe } from '../src/lib/tiles';
import type { Position } from '../src/types';

const skye: Position[] = [[-6.2, 57.3], [-6.1, 57.3]];
afterEach(() => vi.unstubAllGlobals());

it('lit commerces, nuits, eau et lieux en une seule demande', async () => {
  let id = 0;
  const el = (tags: Record<string, string>, lat = 57.3) => ({ type: 'node', id: ++id, lat, lon: -6.15, timestamp: '2025-05-01T00:00:00Z', tags });
  const f = vi.fn(async (_url: string, _o: { body: URLSearchParams }) => new Response(JSON.stringify({ elements: [
    el({ shop: 'convenience', name: 'Co-op' }), el({ tourism: 'wilderness_hut', name: 'Camasunary Bothy' }), el({ tourism: 'hostel', name: 'Skye Basecamp', phone: '+44 1471 822000', website: 'https://exemple.test' }),
    el({ tourism: 'camp_site', tents: 'no' }), el({ natural: 'spring', drinking_water: 'no' }), el({ natural: 'spring' }), el({ natural: 'peak', name: 'Glamaig' }), el({ natural: 'peak' }),
    el({ tourism: 'viewpoint', name: 'Loin' }, 57.308), el({ tourism: 'hotel', name: 'Trop loin' }, 57.32),
  ] })));
  vi.stubGlobal('fetch', f);
  const r = await toutLeLong(skye);
  expect(f).toHaveBeenCalledTimes(1);
  expect(r.commerces.map((c) => c.nom)).toEqual(['Co-op']);
  expect(r.pois.map((p) => [p.nom, p.detail.split(' · ')[0]])).toEqual([['Camasunary Bothy', 'cabane'], ['Skye Basecamp', 'auberge']]);
  expect(r.pois[1]!.fiche).toEqual({ equipements: [], telephones: ['+44 1471 822000'], contact: 'https://exemple.test', majLe: '2025-05-01' });
  expect(r.lieux.map((l) => l.nom)).toEqual(['Source', 'Glamaig']);
  expect(provenance(r.lieux[0]!)).toMatch(/^OpenStreetMap/);
});

describe('carte dessinée', () => {
  it('ne dérange pas l’IGN pour une image qu’il n’a pas', async () => {
    const f = vi.fn(async (_url: string) => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', f);
    const url = cleTuile(FOND_EN_LIGNE.url, tuileDe(skye[0]!, 14));
    expect(lireAdressePlan(url)).toMatchObject({ z: 14, x: 7909 });
    expect(await demanderTuile(url)).toEqual({ statut: 'erreur' });
    expect(f.mock.calls.length).toBeGreaterThan(0);
    expect(f.mock.calls.some(([u]) => u.includes('geopf.fr'))).toBe(false);
  });
  it('change de fond loin de la France seulement', () => {
    expect(fondPour(FOND_EN_LIGNE, [[55.5, -21.1]])).toBe(FOND_EN_LIGNE);
    expect(fondPour(FOND_MARCHE, skye)).toMatchObject({ zoomMax: 15, zoomMin: 9, url: FOND_MARCHE.url });
    expect(fondPour(FOND_MARCHE, skye)).toBe(fondPour(FOND_MARCHE, skye));
  });
  it('adoucit le terrain sans déplacer les points mesurés', () => {
    expect([adoucir(0, 10, 40, 50, 0), adoucir(0, 10, 40, 50, 1)]).toEqual([10, 40]);
    expect(adoucir(0, 10, 20, 30, 0.3)).toBeCloseTo(13);
  });
  it('trace les courbes de niveau au bon endroit', () => {
    // Pente régulière vers l'est : 0, 10, 20 m ; la courbe 15 m passe au milieu de la seconde case.
    expect(courbe(Float32Array.of(0, 10, 20, 0, 10, 20, 0, 10, 20), 3, 15)).toEqual([[1.5, 0, 1.5, 1], [1.5, 1, 1.5, 2]]);
    expect(courbe(Float32Array.of(5, 5, 5, 5), 2, 5)).toEqual([]);
    expect([11, 12, 13, 15].map(ecartCourbes)).toEqual([0, 100, 50, 20]);
  });
});

describe('altitudes mondiales', () => {
  it('décode et interpole', () => {
    expect([...decoder(Uint8ClampedArray.of(128, 100, 128, 255, 127, 255, 0, 255))]).toEqual([100.5, -1]);
    const t = Float32Array.from({ length: 65536 }, (_, i) => i % 256);
    expect(interpoler(t, 10.5, 3)).toBeCloseTo(10.5);
    expect(interpoler(t, -5, 3)).toBe(0);
  });
  it('oublie un échec, garde une réussite', async () => {
    const f = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(1);
    const lire = memoire(f, 2);
    await expect(lire(1, 2, 3)).rejects.toThrow();
    await lire(1, 2, 3);
    await lire(1, 2, 3);
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('carte suisse', () => {
  const plan = (p: Position, z = 15) => cleTuile(FOND_EN_LIGNE.url, tuileDe(p, z));
  const repondre = (octets: number) => vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'image/jpeg' }), blob: async () => new Blob(['x'.repeat(octets)]) }));
  it('prend la suite autour de la Suisse seulement', () => {
    expect(relaisSuisse(plan([7.7491, 46.0207]))).toMatch(/pixelkarte-farbe\/default\/current\/3857\/15\/17089\/\d+\.jpeg$/);
    expect(relaisSuisse(plan([2.35, 48.85]))).toBeNull();
    expect(relaisSuisse('https://exemple.test/15/1/1.png')).toBeNull();
  });
  it('écarte l’image vide rendue hors du pays', async () => {
    vi.stubGlobal('fetch', repondre(668));
    expect(await imageSuisse(plan([7.7491, 46.0207]))).toBeNull();
    vi.stubGlobal('fetch', repondre(30_000));
    expect((await imageSuisse(plan([7.7491, 46.0207])))?.size).toBe(30_000);
  });
  it('n’est jamais gardée hors ligne', async () => {
    const f = vi.fn(async (_url: string) => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', f);
    await demanderTuile(plan([7.7491, 46.0207]));
    expect(f.mock.calls.some(([u]) => u.includes('geo.admin.ch'))).toBe(false);
  });
});
