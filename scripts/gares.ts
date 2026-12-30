// Prépare src/donnees/gares.json : combien de trains et de cars SNCF s'arrêtent à chaque gare, sur quatre semaines ordinaires.
// À relancer à la main au changement d'horaires : télécharger et décompresser « Horaires SNCF » (GTFS, ODbL) de
// https://transport.data.gouv.fr/datasets/horaires-sncf, et les « Gares de voyageurs » (JSON) de https://ressources.data.sncf.com,
// puis : npm run gares -- <dossier> <lundi AAAA-MM-JJ, hors vacances et jours fériés> <gares-de-voyageurs.json>
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const [dossier, lundi, liste] = process.argv.slice(2);
if (!dossier || !lundi || !liste || new Date(`${lundi}T12:00:00Z`).getUTCDay() !== 1) throw new Error('Usage : npm run gares -- <dossier> <lundi AAAA-MM-JJ> <gares-de-voyageurs.json>');
const SEMAINES = 4;

/** Une ligne de CSV, guillemets compris. */
const cases = (l: string): string[] => (l.includes('"') ? [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2] ?? '').replace(/""/g, '"')) : l.split(','));
async function lire(nom: string, faire: (v: (cle: string) => string) => void): Promise<void> {
  let rang: Map<string, number> | null = null;
  for await (const l of createInterface({ input: createReadStream(`${dossier}/${nom}.txt`) })) {
    const c = cases(l.replace(/^\uFEFF/, ''));
    if (!rang) rang = new Map(c.map((x, i) => [x, i]));
    else if (l) {
      const r = rang;
      faire((cle) => c[r.get(cle) ?? -1] ?? '');
    }
  }
}

/** Jours retenus : 0 en semaine, 1 le samedi, 2 le dimanche. */
const jours = new Map(Array.from({ length: SEMAINES * 7 }, (_, i) => {
  const d = new Date(Date.parse(`${lundi}T12:00:00Z`) + i * 86_400_000);
  return [d.toISOString().slice(0, 10).replaceAll('-', ''), i % 7 < 5 ? 0 : i % 7 === 5 ? 1 : 2] as const;
}));
const NOMBRE = [SEMAINES * 5, SEMAINES, SEMAINES] as const;

const services = new Map<string, [number, number, number]>();
await lire('calendar_dates', (v) => {
  const j = jours.get(v('date'));
  if (j === undefined || v('exception_type') !== '1') return;
  const s = services.get(v('service_id')) ?? [0, 0, 0];
  s[j]++;
  services.set(v('service_id'), s);
});
const enCar = new Set<string>();
await lire('routes', (v) => { if (v('route_type') === '3') enCar.add(v('route_id')); });
const trajets = new Map<string, { s: [number, number, number]; car: boolean }>();
await lire('trips', (v) => {
  const s = services.get(v('service_id'));
  if (s) trajets.set(v('trip_id'), { s, car: enCar.has(v('route_id')) });
});
const parent = new Map<string, string>();
const lieux = new Map<string, [lon: number, lat: number]>();
await lire('stops', (v) => {
  if (v('location_type') === '1') lieux.set(v('stop_id'), [Number(v('stop_lon')), Number(v('stop_lat'))]);
  else parent.set(v('stop_id'), v('parent_station'));
});

interface Compte { trains: [number, number, number]; cars: number; heures: Map<number, number> }
const gares = new Map<string, Compte>();
await lire('stop_times', (v) => {
  const t = trajets.get(v('trip_id'));
  const g = parent.get(v('stop_id'));
  // Terminus : on y descend, on n'en part pas.
  if (!t || !g || v('pickup_type') === '1') return;
  const c = gares.get(g) ?? { trains: [0, 0, 0], cars: 0, heures: new Map() };
  gares.set(g, c);
  if (t.car) {
    c.cars += t.s[0];
    return;
  }
  t.s.forEach((n, i) => { c.trains[i as 0 | 1 | 2] += n; });
  if (t.s[0]) {
    const [h, m] = v('departure_time').split(':').map(Number) as [number, number];
    c.heures.set(h * 60 + m, (c.heures.get(h * 60 + m) ?? 0) + t.s[0]);
  }
});

const arrondi = (n: number) => (n > 0 && n < 1 ? Math.max(0.1, Math.round(n * 10) / 10) : Math.round(n));
/** Dernier départ : le plus tard qui roule au moins deux jours de semaine sur cinq. */
const dernier = (h: Map<number, number>): number | null => {
  let n = 0;
  for (const [m, k] of [...h].sort((a, b) => b[0] - a[0])) if ((n += k) >= NOMBRE[0] * 0.4) return m;
  return null;
};
const sortie = [...lieux].flatMap(([id, p]) => {
  const c = gares.get(id);
  const t = c?.trains.map((n, i) => arrondi(n / NOMBRE[i]!)) ?? [0, 0, 0];
  const cars = arrondi((c?.cars ?? 0) / NOMBRE[0]);
  return t.some(Boolean) || cars ? [[Number(p[0].toFixed(4)), Number(p[1].toFixed(4)), ...t, cars, c ? dernier(c.heures) : null]] : [];
});
// L'Île-de-France a ses propres horaires, absents ici : ses gares sont connues, sans desserte. Sans elles, on les dirait fermées.
// Ailleurs, une gare ouverte et absente n'a vraiment aucun train sur la période (Quiberon n'en a qu'en été).
const enIleDeFrance = (p: { lon: number; lat: number }) => p.lon > 1.4 && p.lon < 3.6 && p.lat > 48.1 && p.lat < 49.25;
for (const { position_geographique: p } of JSON.parse(readFileSync(liste, 'utf8')) as { position_geographique: { lon: number; lat: number } | null }[]) {
  if (p && enIleDeFrance(p) && !sortie.some((s) => Math.abs((s[0] as number) - p.lon) < 0.006 && Math.abs((s[1] as number) - p.lat) < 0.004)) sortie.push([Number(p.lon.toFixed(4)), Number(p.lat.toFixed(4))]);
}
if (sortie.length < 2000) throw new Error(`${sortie.length} gares seulement : fichier incomplet ?`);
const [cles, valeurs] = readFileSync(`${dossier}/feed_info.txt`, 'utf8').trim().split(/\r?\n/).map(cases) as [string[], string[]];
const publie = valeurs[cles.indexOf('feed_version')]!;
writeFileSync('src/donnees/gares.json', `${JSON.stringify({ publieLe: publie, du: lundi, au: new Date(Date.parse(`${lundi}T12:00:00Z`) + (SEMAINES * 7 - 1) * 86_400_000).toISOString().slice(0, 10), gares: sortie })}\n`);
console.log(`${sortie.length} gares, horaires publiés le ${publie}.`);
