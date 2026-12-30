// Prépare src/donnees/contours.json : départements (IGN, Licence Ouverte) et massifs des bulletins d'avalanche (Météo-France, Licence Ouverte), simplifiés.
// À relancer à la main si Météo-France change ses massifs : npm run contours -- <liste-massifs.geojson de data.gouv.fr>
import { readFileSync, writeFileSync } from 'node:fs';
import { simplify } from '@turf/turf';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';

const [massifs] = process.argv.slice(2);
if (!massifs) throw new Error('Usage : npm run contours -- <liste-massifs.geojson>');
type Forme = Feature<MultiPolygon | Polygon, Record<string, unknown>>;

/** Anneaux extérieurs et trous, à un kilomètre près ; les îlots minuscules sont laissés. */
function alleger(f: Forme, tolerance: number): number[][][][] {
  const g = simplify(f, { tolerance, highQuality: true }).geometry;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.map((p) => p.map((a) => a.map(([x, y]) => [+x!.toFixed(3), +y!.toFixed(3)])).filter((a) => {
    const [xs, ys] = [a.map((q) => q[0]!), a.map((q) => q[1]!)];
    return a.length > 3 && (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) > 0.0004;
  })).filter((p) => p.length);
}

const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'LIMITES_ADMINISTRATIVES_EXPRESS.LATEST:departement', outputFormat: 'application/json', SRSNAME: 'CRS:84', count: '200' });
const r = await fetch(`https://data.geopf.fr/wfs/ows?${q}`);
if (!r.ok) throw new Error(`IGN : ${r.status}`);
const { features } = (await r.json()) as FeatureCollection<MultiPolygon, Record<string, unknown>>;
const departements = features.map((f) => ({ id: String(f.properties.code_insee), nom: String(f.properties.nom_officiel), formes: alleger(f, 0.01) }))
  // La vigilance de métropole ne couvre pas l'outre-mer.
  .filter((d) => /^(\d\d|2[AB])$/.test(d.id)).sort((a, b) => a.id.localeCompare(b.id));
if (departements.length !== 96) throw new Error(`${departements.length} départements au lieu de 96 : ${JSON.stringify(features[0]?.properties)}`);
const avalanche = (JSON.parse(readFileSync(massifs, 'utf8')) as FeatureCollection<MultiPolygon, Record<string, unknown>>).features
  .map((f) => ({ id: String(f.properties.code), nom: String(f.properties.title), chaine: String(f.properties.mountain), formes: alleger(f, 0.005) }))
  .sort((a, b) => Number(a.id) - Number(b.id));
writeFileSync(new URL('../src/donnees/contours.json', import.meta.url), JSON.stringify({ departements, avalanche }));
console.log(`${departements.length} départements, ${avalanche.length} massifs`);
