import { afterEach, describe, expect, it, vi } from 'vitest';
import { direHoraires, haltes, plusLongSansCourses } from '../src/lib/ravitaillement';
import { commercesLeLong } from '../src/lib/sources/commerces';
import type { Commerce, Position } from '../src/types';

const ligne: Position[] = [[6.9, 45.4], [7.1, 45.4]];
const el = (id: number, tags: Record<string, string>, lon: number, lat = 45.4) => ({ type: 'node', id, lat, lon, timestamp: '2024-05-01T10:00:00Z', tags });
const c = (type: Commerce['type'], d: number, ecart = 0): Commerce => ({ id: `${type}${d}`, nom: 'x', type, nature: 'x', position: [7, 45], d, ecart });
afterEach(() => vi.unstubAllGlobals());

describe('commerces d’OpenStreetMap', () => {
  it('range, date, et écarte ce qui est loin, fermé ou sans rapport', async () => {
    const elements = [
      el(1, { shop: 'bakery', name: 'Le Four', opening_hours: 'Tu-Su 07:00-12:30', phone: '+33 5 61 00 00 00;+33 6 00 00 00 00', check_date: '2026-02-27' }, 7),
      el(2, { shop: 'convenience' }, 6.95), el(3, { amenity: 'restaurant', name: 'Fermé', opening_hours: 'closed' }, 6.95), el(4, { shop: 'supermarket', name: 'Loin' }, 7, 45.42), el(5, { shop: 'clothes' }, 7),
      { type: 'way', id: 6, center: { lat: 45.401, lon: 7.05 }, tags: { amenity: 'restaurant', name: 'Chez Lui', phone: 'voir le site' } },
    ];
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ elements })));
    const r = await commercesLeLong(ligne);
    expect(r.map((x) => [x.nom, x.type])).toEqual([['Épicerie', 'courses'], ['Le Four', 'pain'], ['Chez Lui', 'repas']]);
    expect(r[1]).toMatchObject({ tel: '+33 5 61 00 00 00', majLe: '2026-02-27', horaires: 'Tu-Su 07:00-12:30' });
    expect(r[2]!.tel).toBeUndefined();
  });
  it('change de serveur après un refus ou une réponse coupée, puis renonce', async () => {
    const reponses = [new Response('', { status: 504 }), new Response(JSON.stringify({ elements: [], remark: 'runtime error: timed out' })), new Response(JSON.stringify({ elements: [el(2, { shop: 'convenience' }, 6.95)] }))];
    const f = vi.fn(async (_: string) => reponses.shift()!);
    vi.stubGlobal('fetch', f);
    expect(await commercesLeLong(ligne)).toHaveLength(1);
    expect(new Set(f.mock.calls.map(([u]) => new URL(u).hostname)).size).toBe(2);
    vi.stubGlobal('fetch', async () => new Response('', { status: 504 }));
    await expect(commercesLeLong(ligne)).rejects.toThrow('504');
  });
});

it('regroupe par village et mesure le plus long trajet sans magasin', () => {
  const liste = [c('repas', 1000), c('courses', 2000, 50), c('pain', 10_000), c('repas', 15_000)];
  expect(haltes(liste).map((h) => h.commerces.map((x) => x.type))).toEqual([['courses', 'repas'], ['pain'], ['repas']]);
  expect(plusLongSansCourses(liste, 30_000)).toEqual({ de: 10_000, a: 30_000 });
  expect(plusLongSansCourses([], 30_000)).toEqual({ de: 0, a: 30_000 });
});
it('dit les horaires en français', () => {
  expect(direHoraires('Tu-Fr 16:00-19:30; Sa 09:30-12:30,16:00-19:30; Su off')).toBe('ma-ve 16h-19h30 ; sa 9h30-12h30, 16h-19h30 ; di fermé');
  expect(direHoraires('24/7')).toBe('toujours ouvert');
});
