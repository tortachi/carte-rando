// @vitest-environment node
import { expect, it } from 'vitest';
import { eclaircir } from '../src/lib/eclaircir';

it('de deux repères trop proches, garde le plus important', () => {
  expect(eclaircir([{ x: 0, y: 0, rang: 6 }, { x: 10, y: 0, rang: 1 }, { x: 60, y: 0, rang: 6 }], 32)).toEqual([false, true, true]);
});
it('montre toujours le rang 0, même serré', () => {
  expect(eclaircir([{ x: 0, y: 0, rang: 0 }, { x: 5, y: 0, rang: 0 }, { x: 8, y: 0, rang: 1 }], 32)).toEqual([true, true, false]);
});
it('ne laisse aucun repère près d’un autre, et chaque caché a un voisin montré', () => {
  const places = Array.from({ length: 800 }, (_, i) => ({ x: (i * 7919) % 900 - 300, y: (i * 104729) % 700 - 200, rang: 1 + (i % 6) }));
  const montres = eclaircir(places, 32);
  const visibles = places.filter((_, i) => montres[i]);
  const pres = (p: { x: number; y: number }) => visibles.filter((v) => v !== p && Math.hypot(v.x - p.x, v.y - p.y) < 32).length;
  expect(visibles.every((v) => pres(v) === 0)).toBe(true);
  expect(places.every((p, i) => montres[i] || pres(p) > 0)).toBe(true);
});
