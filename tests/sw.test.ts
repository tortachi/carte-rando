// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

/** Le vrai service worker, avec de faux caches. */
function lancer(contenus: Record<string, Record<string, string>>) {
  const caches = new Map(Object.entries(contenus).map(([n, c]) => [n, new Map(Object.entries(c))]));
  const ecouteurs: Record<string, (e: unknown) => void> = {};
  const fetch = vi.fn(async () => 'réseau');
  runInNewContext(readFileSync('src/sw.js', 'utf8').replace('__VERSION__', 'v3').replace('__FICHIERS__', '[]').replace('__HOTE_TUILES__', 'tuiles.fr'), {
    URL, fetch,
    self: { location: { origin: 'https://moi.fr' }, clients: { claim: async () => {} }, addEventListener: (n: string, f: (e: unknown) => void) => { ecouteurs[n] = f; } },
    caches: {
      keys: async () => [...caches.keys()],
      delete: async (n: string) => caches.delete(n),
      open: async (n: string) => ({ match: async (r: { url: string }) => caches.get(n)?.get(new URL(r.url).pathname) }),
    },
  });
  return {
    noms: () => [...caches.keys()], fetch,
    activer: () => new Promise((ok) => ecouteurs.activate!({ waitUntil: ok })),
    demander: (chemin: string) => new Promise((ok) => ecouteurs.fetch!({ request: { url: `https://moi.fr${chemin}`, method: 'GET' }, respondWith: ok })),
  };
}

it('garde la version précédente pour une page encore ouverte, et elle seule', async () => {
  const sw = lancer({ 'rando-appli-0': {}, 'carte-rando-appli-v1': {}, 'carte-rando-appli-v2': { '/assets/3d-abc.js': 'ancienne 3D', '/': 'vieille page' }, 'carte-rando-appli-v3': { '/assets/index.js': 'nouveau' }, autre: {} });
  await sw.activer();
  expect(sw.noms()).toEqual(['carte-rando-appli-v2', 'carte-rando-appli-v3', 'autre']);
  expect(await sw.demander('/assets/index.js')).toBe('nouveau');
  expect(await sw.demander('/assets/3d-abc.js')).toBe('ancienne 3D');
  expect(await sw.demander('/')).toBe('réseau');
});
