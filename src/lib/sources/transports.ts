// Gares, gares routières et embarcadères de l'IGN, arrêts de car d'OpenStreetMap : venir et repartir sans voiture.
import type { AccesBout, Position, Transport } from '../../types';
import { avecDesserte, sansTrain } from '../desserte';
import { distance, projeter } from '../geo';
import { lireJson } from '../http';
import { loinDeFrance } from '../territoires';
import { creerProche, degresLat, degresLon, emprises, jourDe, lireCouche, parLots, sommets, type Emprise, type Entite } from './bdtopo';
import { ficheLe, idOsm, interrogerOverpass, lieuDe, type Element } from './overpass';

/** À vol d'oiseau, autour du départ et de l'arrivée. */
const RAYON_BOUT = 20_000;
/** S'il n'y a aucune gare de train dans ce rayon, on cherche jusque-là. */
const RAYON_LOIN = 45_000;
export const MARGE_CHEMIN = 3000;
const MARGE_ARRET = 500;
/** Au-delà, on ne propose pas d'y aller à pied. */
const MAX_A_PIED = 15_000;
/** Un chemin a des points rapprochés ; de longues lignes droites, à la suite, sont une traversée en bateau. */
const DROITE = 500;
const TRAVERSEE = 2000;

const NATURES: Record<string, Transport['type']> = {
  'Gare voyageurs uniquement': 'train', 'Gare voyageurs et fret': 'train', 'Arrêt voyageurs': 'train', 'Gare routière': 'car', 'Gare maritime': 'bateau',
};
const FILTRE = `nature IN (${Object.keys(NATURES).map((n) => `'${n}'`).join(',')}) AND etat_de_l_objet='En service'`;
const NOMS: Record<Transport['type'], string> = { train: 'Gare sans nom', car: 'Gare routière', bateau: 'Gare maritime' };

export function versGare({ properties: p, geometry }: Entite, ligne: Position[]): Transport | null {
  const type = NATURES[String(p.nature)];
  const s = sommets(geometry?.coordinates);
  if (!type || !s.length) return null;
  const position: Position = [0, 1].map((k) => Number((s.reduce((t, q) => t + q[k as 0 | 1], 0) / s.length).toFixed(6))) as Position;
  const majLe = jourDe(p.date_modification) ?? jourDe(p.date_creation);
  return {
    id: String(p.cleabs), nom: String(p.toponyme ?? '').trim() || NOMS[type], type, position, ...projeter(ligne, position),
    ...(p.nature_detaillee === 'Arrêt touristique saisonnier' ? { saisonnier: true } : {}),
    ...(majLe ? { majLe } : {}),
  };
}

/** Chemin à pied le plus court entre deux points, par le calcul d'itinéraire de l'IGN ; rien si l'on ne peut pas y aller à pied. */
export async function cheminAPied(de: Position, a: Position, maxM = MAX_A_PIED, ecartM = 500): Promise<{ distance: number; ligne: Position[] } | undefined> {
  const q = new URLSearchParams({
    resource: 'bdtopo-osrm', profile: 'pedestrian', optimization: 'shortest', start: de.join(','), end: a.join(','),
    geometryFormat: 'geojson', getSteps: 'false', getBbox: 'false', distanceUnit: 'meter',
  });
  const r = await lireJson<{ distance: number; geometry: { coordinates: Position[] } }>(`https://data.geopf.fr/navigation/itineraire?${q}`, 'Itinéraire')
    // « No path found » : une réponse, pas une panne.
    .catch((e: Error) => { if (/: 404$/.test(e.message)) return undefined; throw e; });
  if (!r) return undefined;
  const [debut, fin] = [r.geometry.coordinates[0]!, r.geometry.coordinates.at(-1)!];
  // De l'autre côté de l'eau, le service s'arrête au chemin le plus proche : ce n'est pas la gare.
  if (distance(debut, de) > ecartM || distance(fin, a) > ecartM || r.distance > maxM) return undefined;
  // Il fait aussi prendre le bateau, compté comme de la marche.
  const droites = r.geometry.coordinates.map((p, i, l) => (i ? distance(l[i - 1]!, p) : 0)).filter((m) => m > DROITE);
  if (droites.reduce((s, m) => s + m, 0) > TRAVERSEE) return undefined;
  return { distance: r.distance, ligne: r.geometry.coordinates };
}

const aPied = (de: Position, a: Position): Promise<Omit<AccesBout, 'vol'>> =>
  cheminAPied(de, a).then((c) => (c ? { pied: Math.round(c.distance) } : {}), () => ({ nonCalcule: true }));

const autour = ([lon, lat]: Position, m = RAYON_BOUT): Emprise => [lon - degresLon(m, lat), lat - degresLat(m), lon + degresLon(m, lat), lat + degresLat(m)];

export async function garesLeLong(ligne: Position[]): Promise<Transport[]> {
  const [depart, arrivee] = [ligne[0]!, ligne.at(-1)!];
  const boucle = distance(depart, arrivee) < 1000;
  const etranger = loinDeFrance(ligne);
  const cadres = [autour(depart), ...(boucle ? [] : [autour(arrivee)]), ...emprises(ligne, MARGE_CHEMIN, 25_000)];
  const gares = new Map<string, Transport>();
  const lire = async (ou: Emprise[]) => {
    for (const e of (await parLots(ou, (c) => lireCouche('equipement_de_transport', c, FILTRE))).flat()) {
      const id = String(e.properties.cleabs);
      const g = gares.has(id) ? null : versGare(e, ligne);
      if (g) gares.set(id, g);
    }
    for (const g of await avecDesserte([...gares.values()])) gares.set(g.id, g);
  };
  if (etranger) {
    // Hors de l'IGN : gares et embarcadères d'OpenStreetMap autour des deux bouts, le reste est lu avec les arrêts.
    for (const p of boucle ? [depart] : [depart, arrivee]) {
      for (const e of await interrogerOverpass([p, p], RAYON_LOIN, criteresGares)) {
        const g = versArret(e, (q) => projeter(ligne, q));
        if (g && !gares.has(g.id)) gares.set(g.id, g);
      }
    }
  } else await lire(cadres);
  const bouts = [['depart', depart], ...(boucle ? [] : [['arrivee', arrivee]])] as ['depart' | 'arrivee', Position][];
  const boutsSansGare = bouts.filter(([, p]) => ![...gares.values()].some((g) => g.type === 'train' && !sansTrain(g) && distance(p, g.position) <= RAYON_BOUT));
  if (!etranger) await lire(boutsSansGare.map(([, p]) => autour(p, RAYON_LOIN)));
  const taches: (() => Promise<void>)[] = [];
  for (const [bout, p] of bouts) {
    const proches = [...gares.values()].map((g) => ({ g, vol: distance(p, g.position) })).filter((x) => x.vol <= (x.g.type === 'train' ? RAYON_LOIN : RAYON_BOUT))
      // Une gare où plus rien ne passe ne prend la place d'une vraie que s'il n'y a qu'elle.
      .sort((a, b) => Number(sansTrain(a.g)) - Number(sansTrain(b.g)) || a.vol - b.vol);
    for (const [type, n] of [['train', 2], ['car', 1], ['bateau', 1]] as const) {
      for (const { g, vol } of proches.filter((x, _, l) => x.g.type === type && (x.vol <= RAYON_BOUT || !l.some((y) => y.g.type === type && !sansTrain(y.g) && y.vol <= RAYON_BOUT))).slice(0, n)) {
        taches.push(async () => {
          g[bout] = { vol: Math.round(vol), ...(vol > MAX_A_PIED ? {} : etranger ? { nonCalcule: true } : await aPied(p, g.position)) };
        });
      }
    }
  }
  await parLots(taches, (t) => t());
  // À l'étranger, ce qui borde le chemin est lu avec les arrêts : ne pas le compter deux fois.
  return [...gares.values()].filter((g) => g.depart || g.arrivee || (!etranger && g.ecart <= MARGE_CHEMIN)).sort((a, b) => a.d - b.d);
}

const criteresGares = (cadre: string): string[] => [`nwr[railway~"^(station|halt)$"][name][station!~"subway|light_rail|miniature"][usage!=tourism](${cadre});`, `nwr[amenity=ferry_terminal][name](${cadre});`];

/** Critères de recherche dans OpenStreetMap ; à l'étranger, les gares aussi, que l'IGN ne connaît pas. */
export const criteresArrets = (cadre: string, etranger = false): string[] => [
  `node[highway=bus_stop][name](${cadre});`,
  ...(etranger ? [`nwr[railway~"^(station|halt)$"][name](${cadre});`, `nwr[amenity~"^(bus_station|ferry_terminal)$"][name](${cadre});`] : []),
];

export function versArret(e: Element, proche: ReturnType<typeof creerProche>): Transport | null {
  const t = e.tags ?? {};
  const type = t.highway === 'bus_stop' || t.amenity === 'bus_station' ? 'car' : t.railway === 'station' || t.railway === 'halt' ? 'train' : t.amenity === 'ferry_terminal' ? 'bateau' : null;
  const position = lieuDe(e);
  const nom = t.name?.trim();
  if (!type || !position || !nom) return null;
  const ici = proche(position);
  if (!ici || (type === 'car' && ici.ecart > MARGE_ARRET)) return null;
  const majLe = ficheLe(e);
  return { id: idOsm(e), nom, type, position, ...ici, ...(majLe ? { majLe } : {}) };
}

/** Un arrêt par nom et par endroit : il y en a un de chaque côté de la route. */
export function trierArrets(elements: Element[], ligne: Position[]): Transport[] {
  const proche = creerProche(ligne, 1000);
  const gardes: Transport[] = [];
  for (const a of elements.map((e) => versArret(e, proche)).filter((x) => x !== null).sort((x, y) => x.ecart - y.ecart)) {
    if (!gardes.some((g) => g.type === a.type && g.nom === a.nom && distance(g.position, a.position) < 400)) gardes.push(a);
  }
  return gardes.sort((a, b) => a.d - b.d);
}
