import { afterEach, expect, it, vi } from 'vitest';
import { lireJson } from '../src/lib/http';

afterEach(() => vi.unstubAllGlobals());
const suite = (...statuts: number[]) => {
  const f = vi.fn(async () => new Response('{"ok":1}', { status: statuts.shift() ?? 200 }));
  vi.stubGlobal('fetch', f);
  return f;
};

it('redemande à un service débordé, deux fois au plus', async () => {
  const f = suite(429, 503);
  expect(await lireJson('https://exemple.fr/', 'Essai')).toEqual({ ok: 1 });
  expect(f).toHaveBeenCalledTimes(3);
  suite(429, 429, 429);
  await expect(lireJson('https://exemple.fr/', 'Essai')).rejects.toThrow('Essai : 429');
});
it('ne redemande après un refus 400 qu’à l’IGN, et jamais sans réseau', async () => {
  suite(400);
  expect(await lireJson('https://data.geopf.fr/wfs', 'IGN')).toEqual({ ok: 1 });
  const f = suite(400);
  await expect(lireJson('https://exemple.fr/', 'Essai')).rejects.toThrow('400');
  expect(f).toHaveBeenCalledTimes(1);
  const coupe = vi.fn().mockRejectedValue(new TypeError('hors ligne'));
  vi.stubGlobal('fetch', coupe);
  await expect(lireJson('https://data.geopf.fr/wfs', 'IGN')).rejects.toThrow('hors ligne');
  expect(coupe).toHaveBeenCalledTimes(1);
});
