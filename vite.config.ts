/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const lister = (dossier: string): string[] =>
  readdirSync(dossier, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? lister(join(dossier, e.name)) : [join(dossier, e.name)],
  );

/** Écrit dist/sw.js avec la liste exacte des fichiers construits, pour un démarrage sans réseau. */
function serviceWorker(hoteTuiles: string): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    closeBundle() {
      const fichiers = lister('dist').filter((f) => !f.endsWith('sw.js')).sort();
      const empreinte = createHash('sha1');
      for (const f of fichiers) empreinte.update(f).update(readFileSync(f));
      const sw = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', empreinte.digest('hex').slice(0, 8))
        .replace('__FICHIERS__', JSON.stringify(['./', ...fichiers.map((f) => `./${relative('dist', f)}`)]))
        .replace('__HOTE_TUILES__', hoteTuiles);
      writeFileSync('dist/sw.js', sw);
    },
  };
}

/** Politique de sécurité, ajoutée à la construction seulement (le serveur de développement injecte du script). */
function securite(origineTuiles: string): Plugin {
  const regles = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `img-src 'self' data: blob: https://data.geopf.fr https://www.ign.es https://tile.openmaps.fr https://tile.opentopomap.org https://tile.waymarkedtrails.org ${origineTuiles}`,
    `connect-src 'self' https://data.geopf.fr https://www.ign.es https://wmts.geo.admin.ch https://hiking.waymarkedtrails.org https://www.refuges.info https://overpass.private.coffee https://overpass-api.de https://tiles.openfreemap.org https://elevation-tiles-prod.s3.amazonaws.com https://api.open-meteo.com https://hubeau.eaufrance.fr https://raw.githubusercontent.com/tortachi/carte-rando/bulletins/ ${origineTuiles}`,
  ];
  return {
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: regles.join('; ').trim() }, injectTo: 'head-prepend' },
    ],
  };
}

/** « 2026-12-29 · a1b2c3d » : date et commit, pour savoir quelle version tourne sur le téléphone. */
function versionAppli(): string {
  if (process.env.VERSION_APPLI) return process.env.VERSION_APPLI;
  try {
    return execSync('git log -1 --format="%cs · %h"', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'locale';
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const perso = env.VITE_TUILES_URL ? new URL(env.VITE_TUILES_URL.replace('{s}', 'a').replace('{r}', '')) : null;
  return {
    // Chemins relatifs : fonctionne à la racine comme sous https://compte.github.io/depot/.
    base: './',
    worker: { format: 'es' },
    // Les bibliothèques à part de l'appli : elles changent rarement, et une mise à jour ne les retélécharge pas (voir src/sw.js).
    build: { rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'maplibre', test: /node_modules\/maplibre-gl\// },
      { name: 'bibliotheques', test: /node_modules\/(react|react-dom|scheduler|leaflet[^/]*)\// },
    ] } } } },
    define: { __VERSION_APPLI__: JSON.stringify(versionAppli()) },
    plugins: [react(), securite(perso?.origin ?? ''), serviceWorker(perso?.hostname ?? 'data.geopf.fr')],
    test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'], setupFiles: ['tests/nettoyer.ts'] },
  };
});
