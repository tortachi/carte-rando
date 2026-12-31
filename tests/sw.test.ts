// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

/** Le vrai service worker, avec de faux caches. */
function lancer(contenus: Record<string, Record<string, unknown>>, fichiers: string[] = [], enPanne = '') {
  const caches = new Map(Object.entries(contenus).map(([n, c]) => [n, new Map(Object.entries(c))]));
  const ecouteurs: Record<string, (e: unknown) => void> = {};
  const fetch = vi.fn(async (r: { url: string }): Promise<unknown> => {
    if (!fichiers.length) return 'réseau';
    if (r.url.endsWith(enPanne || 'aucun')) throw new Error('coupé');
    return { ok: true, de: 'réseau' };
  });
  class Request { url: string; constructor(f: string) { this.url = new URL(f, 'https://moi.fr/').href; } }
  runInNewContext(readFileSync('src/sw.js', 'utf8').replace('__VERSION__', 'v3').replace('__FICHIERS__', JSON.stringify(fichiers)).replace('__HOTE_TUILES__', 'tuiles.fr'), {
    URL, Request, fetch,
    self: { skipWaiting: async () => {}, location: { origin: 'https://moi.fr' }, clients: { claim: async () => {} }, addEventListener: (n: string, f: (e: unknown) => void) => { ecouteurs[n] = f; } },
    caches: {
      keys: async () => [...caches.keys()],
      delete: async (n: string) => caches.delete(n),
      open: async (n: string) => {
        if (!caches.has(n)) caches.set(n, new Map());
        const c = caches.get(n)!;
        return { match: async (r: { url: string }) => c.get(new URL(r.url).pathname), put: async (r: { url: string }, v: unknown) => void c.set(new URL(r.url).pathname, v) };
      },
    },
  });
  return {
    noms: () => [...caches.keys()], fetch,
    contenu: (n: string) => Object.fromEntries(caches.get(n) ?? []),
    installer: () => new Promise((ok, non) => ecouteurs.install!({ waitUntil: (p: Promise<unknown>) => p.then(ok, non) })),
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

const V2 = { 'carte-rando-appli-v2': { '/assets/lib-abc.js': { ok: true, de: 'v2' }, '/index.html': { ok: true, de: 'v2' } } };
const FICHIERS = ['./index.html', './assets/lib-abc.js', './assets/index-def.js'];

it('à la mise à jour, ne télécharge que ce qui a changé', async () => {
  const sw = lancer(V2, FICHIERS);
  await sw.installer();
  expect(sw.fetch.mock.calls.map(([r]) => new URL(r.url).pathname).sort()).toEqual(['/assets/index-def.js', '/index.html']);
  expect(sw.contenu('carte-rando-appli-v3')).toMatchObject({ '/assets/lib-abc.js': { de: 'v2' }, '/index.html': { de: 'réseau' }, '/assets/index-def.js': { de: 'réseau' } });
});

it('une mise à jour coupée en route ne laisse rien et garde la version en place', async () => {
  const sw = lancer(V2, FICHIERS, 'index-def.js');
  await expect(sw.installer()).rejects.toThrow('coupé');
  expect(sw.noms()).toEqual(['carte-rando-appli-v2']);
});
