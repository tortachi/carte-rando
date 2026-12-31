// Prépare src/donnees/catalogue.json : relief, accès, règles de bivouac et climat des itinéraires de MASSIFS.
// À relancer à la main (npm run catalogue) quand un itinéraire change. Chaque réponse est gardée dans node_modules/.catalogue-cache.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { avisBivouac } from '../src/lib/bivouac';
import { profilIgn } from '../src/lib/elevation';
import { creerFiche, type Climat, type FicheItineraire } from '../src/lib/fiche';
import { cumul, distance, echantillonner, extraire, longueur, positionA } from '../src/lib/geo';
import { MASSIFS } from '../src/lib/massifs';
import { parLots } from '../src/lib/sources/bdtopo';
import { interrogerOverpass, type Element } from '../src/lib/sources/overpass';
import { sortiesLeLong } from '../src/lib/sources/sorties';
import { decoder } from '../src/lib/sources/terrarium';
import { criteresArrets, garesLeLong, trierArrets } from '../src/lib/sources/transports';
import { traceWaymarked } from '../src/lib/sources/waymarked';
import { zonesLeLong } from '../src/lib/sources/zones';
import { loinDeFrance } from '../src/lib/territoires';
import { REGLAGES_PAR_DEFAUT, type PointProfil, type Position, type Sortie, type Transport } from '../src/types';

const CACHE = 'node_modules/.catalogue-cache';
const ANNEES = [2018, 2025] as const;
/** Refroidissement moyen de l'air avec l'altitude, en °C par mètre. */
const GRADIENT = 0.006;
mkdirSync(CACHE, { recursive: true });
mkdirSync('src/donnees', { recursive: true });

async function garder<T>(cle: string, faire: () => Promise<T>): Promise<T> {
  const f = `${CACHE}/${cle}.json`;
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')) as T;
  const v = await faire();
  writeFileSync(f, JSON.stringify(v));
  return v;
}
/** Sans les arrêts de car : le serveur d'OpenStreetMap refuse vite, le reste n'a pas à l'attendre. */
const SANS_CARS = process.argv.includes('--sans-cars');
const attendre = (s: number) => new Promise((ok) => setTimeout(ok, s * 1000));

/** Une connexion coupée en route se redemande : le script fait des centaines de lectures d'affilée. */
const fetchSimple = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  for (let essai = 0; ; essai++) {
    try {
      return await fetchSimple(url, options);
    } catch (e) {
      if (!(e instanceof TypeError) || essai >= 5) throw e;
      await attendre(2 + essai * 2);
    }
  }
};

/** Image PNG sans palette ni entrelacement, comme celles du relief mondial : Node ne sait pas les lire seul. */
function lirePng(b: Buffer): Uint8ClampedArray {
  const [largeur, hauteur, canaux] = [b.readUInt32BE(16), b.readUInt32BE(20), b[25] === 6 ? 4 : 3];
  const morceaux: Buffer[] = [];
  for (let i = 8; i < b.length;) {
    const n = b.readUInt32BE(i);
    if (b.toString('latin1', i + 4, i + 8) === 'IDAT') morceaux.push(b.subarray(i + 8, i + 8 + n));
    i += n + 12;
  }
  const brut = inflateSync(Buffer.concat(morceaux));
  const pas = largeur * canaux;
  const lignes = new Uint8Array(pas * hauteur);
  for (let y = 0; y < hauteur; y++) {
    const filtre = brut[y * (pas + 1)]!;
    for (let x = 0; x < pas; x++) {
      const g = x >= canaux ? lignes[y * pas + x - canaux]! : 0;
      const h = y ? lignes[(y - 1) * pas + x]! : 0;
      const c = x >= canaux && y ? lignes[(y - 1) * pas + x - canaux]! : 0;
      const p = g + h - c;
      const paeth = Math.abs(p - g) <= Math.abs(p - h) && Math.abs(p - g) <= Math.abs(p - c) ? g : Math.abs(p - h) <= Math.abs(p - c) ? h : c;
      lignes[y * pas + x] = brut[y * (pas + 1) + 1 + x]! + [0, g, h, (g + h) >> 1, paeth][filtre]!;
    }
  }
  const sortie = new Uint8ClampedArray(largeur * hauteur * 4);
  for (let i = 0; i < largeur * hauteur; i++) for (let k = 0; k < 4; k++) sortie[i * 4 + k] = k < canaux ? lignes[i * canaux + k]! : 255;
  return sortie;
}

async function profilMonde(ligne: Position[]): Promise<PointProfil[]> {
  const points = echantillonner(ligne, 50);
  const d = cumul(points);
  const tuiles = new Map<string, Promise<Float32Array>>();
  const n = 2 ** 12;
  return Promise.all(points.map(async ([lon, lat], i) => {
    const x = ((lon + 180) / 360) * n;
    const y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
    const cle = `${Math.floor(x)}/${Math.floor(y)}`;
    if (!tuiles.has(cle)) tuiles.set(cle, fetch(`https://elevation-tiles-prod.s3.amazonaws.com/terrarium/12/${cle}.png`).then(async (r) => decoder(lirePng(Buffer.from(await r.arrayBuffer())))));
    const t = await tuiles.get(cle)!;
    return { d: d[i]!, alt: Math.max(0, t[Math.floor((y % 1) * 256) * 256 + Math.floor((x % 1) * 256)]!) };
  }));
}

/**
 * Neige au sol : celle qui tombe s'ajoute, celle qui fond s'enlève (4 mm d'eau par degré au-dessus de zéro et par jour).
 * Le modèle météo ne voit pas les sommets, trop fins pour lui ; ce calcul-ci dépend de l'altitude demandée.
 */
function neigeAuSol(t: number[], pluie: number[]): boolean[] {
  let stock = 0;
  return t.map((x, i) => {
    stock = Math.max(0, stock + (x < 1 ? pluie[i]! : 0) - Math.max(0, x) * 4);
    return stock >= 15; // environ 5 cm de neige tassée
  });
}

async function climat(id: string, ligne: Position[], profil: PointProfil[]): Promise<Climat[]> {
  const total = longueur(ligne);
  const n = Math.max(1, Math.round(total / 130_000));
  const sortie: Climat[] = [];
  for (let k = 0; k < n; k++) {
    const haut = profil.filter((p) => p.alt !== null && p.d >= (total * k) / n && p.d <= (total * (k + 1)) / n).reduce((m, p) => (p.alt! > m.alt! ? p : m));
    const [lon, lat] = positionA(ligne, haut.d);
    const alt = Math.round(haut.alt!);
    const j = await garder(`climat-${id}-${k}`, async () => {
      const q = new URLSearchParams({
        latitude: lat.toFixed(3), longitude: lon.toFixed(3), elevation: String(alt), start_date: `${ANNEES[0] - 1}-09-01`, end_date: `${ANNEES[1]}-12-20`,
        daily: 'temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum', timezone: 'auto',
      });
      for (let essai = 0; ; essai++) {
        const r = await fetch(`https://archive-api.open-meteo.com/v1/archive?${q}`);
        if (r.ok) return ((await r.json()) as { daily: Record<string, (number | null)[]> & { time: string[] } }).daily;
        if (essai >= 6) throw new Error(`climat ${r.status} ${await r.text()}`);
        await attendre(61);
      }
    });
    const col = (c: string) => (j[c] as (number | null)[]).map((v) => v ?? 0);
    const mois = (j.time as string[]).map((x) => Number(x.slice(5, 7)) - 1);
    const garde = (j.time as string[]).map((x) => Number(x.slice(0, 4)) >= ANNEES[0]);
    const parMois = (v: number[]) => Array.from({ length: 12 }, (_, m) => {
      const l = v.filter((_x, i) => mois[i] === m && garde[i]);
      return Math.round(l.reduce((s, x) => s + x, 0) / l.length);
    });
    const [moyenne, pluie] = [col('temperature_2m_mean'), col('precipitation_sum')];
    sortie.push({
      d: Math.round(haut.d), alt, tmin: parMois(col('temperature_2m_min')), tmax: parMois(col('temperature_2m_max')), pluie: parMois(pluie.map((p) => (p >= 2 ? 100 : 0))),
      neige: Array.from({ length: 7 }, (_, i) => parMois(neigeAuSol(moyenne.map((t) => t + (alt - i * 500) * GRADIENT), pluie).map((o) => (o ? 100 : 0)))),
    });
  }
  return sortie;
}

const communeDe = async (a: Transport): Promise<string | undefined> =>
  (await garder(`commune-${a.id}`, async () => (await fetch(`https://geo.api.gouv.fr/communes?lat=${a.position[1]}&lon=${a.position[0]}&fields=nom`)).json() as Promise<{ nom: string }[]>))[0]?.nom;

/** L'IGN laisse parfois « Gare routière » tout court : la commune dit où elle est. */
const nommer = (gares: Transport[]): Promise<Transport[]> =>
  Promise.all(gares.map(async (g) => (/^(gare routière|gare maritime|gare sans nom)$/i.test(g.nom) ? { ...g, nom: `${g.nom.replace(/ sans nom/i, '')} de ${(await communeDe(g)) ?? '?'}`.replace(/ de ([AEIOUYÉÈH])/, ' d’$1').replace(' de Le ', ' du ').replace(' de Les ', ' des ') } : g)));

/** Arrêts de car, un par commune, sous le nom de la commune : « Mairie » ne dirait rien. */
async function cars(id: string, ligne: Position[]): Promise<Transport[]> {
  const loin = loinDeFrance(ligne);
  const total = longueur(ligne);
  const lus = new Map<string, Element>();
  // Une demande à la fois, sans insister : le serveur est gratuit et souvent débordé.
  for (let de = 0; de < total; de += 120_000) {
    const morceau = await garder(`cars-${id}-${de / 1000}`, async () => {
      for (let essai = 0; ; essai++) {
        await attendre(essai ? 12 : 3); // il demande 10 s de pause quand il est débordé
        try {
          return await interrogerOverpass(ligne, 500, (c) => [...criteresArrets(c, loin), ...(loin ? [`node[place~"^(town|village)$"][name](${c});`] : [])], { de, a: Math.min(total, de + 120_000) });
        } catch (e) {
          if (essai >= 40) throw e;
          console.error(`  cars ${id} km ${de / 1000}, essai ${essai + 1} : ${String(e)}`);
        }
      }
    });
    for (const e of morceau) lus.set(`${e.type}${e.id}`, e);
  }
  const elements = [...lus.values()];
  const arrets = trierArrets(elements, ligne);
  const villages = elements.filter((e) => e.tags?.place);
  const gardes: Transport[] = [];
  for (const a of arrets.filter((x) => x.type === 'car').sort((x, y) => x.ecart - y.ecart)) {
    if (gardes.some((g) => Math.abs(g.d - a.d) < 3000)) continue;
    const nom = loin
      ? villages.map((v) => ({ nom: v.tags!.name!, m: distance([v.lon!, v.lat!], a.position) })).filter((v) => v.m < 3000).sort((x, y) => x.m - y.m)[0]?.nom ?? a.nom
      : (await communeDe(a)) ?? a.nom;
    gardes.push({ ...a, nom });
  }
  return [...arrets.filter((a) => a.type !== 'car'), ...gardes];
}

async function preparer(id: string, nom: string): Promise<[string, FicheItineraire]> {
  const trace = await garder(`trace-${id}`, () => traceWaymarked(id));
  const ligne = trace.morceaux[0]!;
  const total = longueur(ligne);
  const [profil, gares, zones] = [
    await garder(`profil-${id}`, () => (loinDeFrance(ligne) ? profilMonde(ligne) : profilIgn(ligne))),
    // À l’étranger, les gares au bord du chemin sont lues avec les cars.
    await garder(`gares2-${id}`, () => (loinDeFrance(ligne) ? Promise.resolve([]) : garesLeLong(ligne))),
    await garder(`zones-${id}`, () => (loinDeFrance(ligne) ? Promise.resolve([]) : zonesLeLong(ligne))),
  ];
  // Les routes ne servent qu'à la règle « à plus d'une heure » : on les lit seulement dans ces parcs.
  const sorties = (await Promise.all(zones.filter((z) => /^FR330000[356]$/.test(z.id)).flatMap((z) => z.passages).map(async (p) => {
    const [de, a] = [Math.max(0, p.de - 4000), Math.min(total, p.a + 4000)];
    return (await garder(`sorties-${id}-${Math.round(de)}`, async () => (await sortiesLeLong(extraire(ligne, de, a))).sorties)).map((s): Sortie => ({ ...s, d: s.d + de }));
  }))).flat();
  const transports = [...(await nommer(gares)), ...(SANS_CARS ? [] : await cars(id, ligne))];
  const rando = { id, nom, creeLe: 0, ligne, profil, pois: [], nuits: [], manques: [], zones, sorties };
  const f = creerFiche(ligne, profil, transports);
  const court = (p: Position): Position => [Number(p[0].toFixed(5)), Number(p[1].toFixed(5))];
  const fiche: FicheItineraire = {
    ...f, milieu: court(f.milieu), acces: f.acces.map((a) => ({ ...a, position: court(a.position) })),
    tente: f.km.map((_, i) => avisBivouac(rando, Math.min(total - 1, i * 1000 + 500), REGLAGES_PAR_DEFAUT).etat[0]!).join(''),
    climat: await climat(id, ligne, profil),
  };
  console.log(`${nom} : ${(total / 1000).toFixed(0)} km, ${fiche.acces.map((a) => `${a.type[0]}:${a.nom}@${(a.d / 1000).toFixed(0)}`).join(' ')}`);
  return [id, fiche];
}

const catalogue: Record<string, FicheItineraire> = {};
const rates: string[] = [];
await parLots(MASSIFS.flatMap((m) => m.itineraires), async ({ id, nom }) => {
  try {
    const [cle, fiche] = await preparer(id, nom);
    catalogue[cle] = fiche;
  } catch (e) {
    rates.push(nom);
    console.error(`RATÉ ${nom} :`, e);
  }
}, SANS_CARS ? 3 : 1);
if (rates.length) process.exitCode = 1;
else writeFileSync('src/donnees/catalogue.json', `${JSON.stringify({ faitLe: new Date().toISOString().slice(0, 10), annees: ANNEES, fiches: Object.fromEntries(MASSIFS.flatMap((m) => m.itineraires).map(({ id }) => [id, catalogue[id]])) })}\n`);
