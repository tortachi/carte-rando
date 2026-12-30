// Espaces protégés traversés par le parcours : limites officielles du Patrinat (OFB, MNHN), servies par l'IGN.
import type { Position, Zone } from '../../types';
import { cumul, echantillonner } from '../geo';
import { lireJson } from '../http';
import { emprises, jourDe, parLots, WFS, type Emprise, type Entite } from './bdtopo';

const COUCHES: [couche: string, type: Zone['type']][] = [
  ['patrinat_pn2:pn', 'parc'],
  ['patrinat_rnn:rnn', 'reserve'],
  ['patrinat_rnr:rnr', 'reserve'],
  ['patrinat_rnc:pnm', 'reserve'], // réserves de Corse, malgré le nom de la couche
  ['patrinat_rb:rb', 'biologique'], // réserves de l'ONF, comme les gorges de la Frau sur le GR 107
  ['patrinat_rncfs:rncfs', 'faune'], // Orlu, Bauges, Caroux…
  ['patrinat_apb:apb', 'biotope'],
];
const PAS_M = 25;
/** Un tracé qui longe une limite entre et sort sans arrêt : on réunit les passages proches. */
const RACCORD_M = 200;

type Anneau = Position[];

/** Polygones avec leurs trous, quel que soit le type de géométrie. */
export function polygones(g: Entite['geometry']): Anneau[][] {
  if (g?.type === 'Polygon') return [g.coordinates as Anneau[]];
  return g?.type === 'MultiPolygon' ? (g.coordinates as Anneau[][]) : [];
}

/** Règle pair-impair sur tous les anneaux : un trou annule l'intérieur. */
export function dedans([x, y]: Position, anneaux: Anneau[]): boolean {
  let oui = false;
  for (const a of anneaux) {
    for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
      const [xi, yi] = a[i]!;
      const [xj, yj] = a[j]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) oui = !oui;
    }
  }
  return oui;
}

export function versZone({ properties: p, geometry }: Entite, type: Zone['type'], points: Position[], d: number[]): Zone | null {
  const id = String(p.id_mnhn ?? '');
  // FR34 : aire d'adhésion d'un parc national, où les règles du cœur ne s'appliquent pas.
  if (!/^FR\d{7}$/.test(id) || id.startsWith('FR34')) return null;
  const formes = polygones(geometry);
  const passages: Zone['passages'] = [];
  points.forEach((q, i) => {
    if (!formes.some((f) => dedans(q, f))) return;
    const dernier = passages.at(-1);
    if (dernier && d[i]! - dernier.a <= RACCORD_M) dernier.a = d[i]!;
    else passages.push({ de: d[i]!, a: d[i]!, entree: q });
  });
  if (!passages.length) return null;
  const majLe = jourDe(p.modif_geo) ?? jourDe(p.modif_adm) ?? jourDe(p.date_crea);
  // « Gorges de la Frau (des) » → « Gorges de la Frau ».
  const nom = String(p.nom_site ?? '').trim().replace(/ \((de|du|des|de la|de l['’]|d['’])\)$/i, '') || 'Sans nom';
  // FR35 : réserve intégrale de parc national ; FR24 : réserve biologique intégrale.
  return { id, nom, type: /^FR(35|24)/.test(id) ? 'integrale' : type, passages, ...(majLe ? { majLe } : {}) };
}

function lire(couche: string, e: Emprise): Promise<{ features: Entite[] }> {
  const q = new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: couche, outputFormat: 'application/json', SRSNAME: 'CRS:84',
    count: '500', CQL_FILTER: `BBOX(geom,${e.map((v) => v.toFixed(5)).join(',')},'CRS:84')`,
  });
  return lireJson(`${WFS}?${q}`, 'Espaces protégés');
}

export async function zonesLeLong(ligne: Position[]): Promise<Zone[]> {
  const points = echantillonner(ligne, PAS_M);
  const brut = cumul(points);
  const facteur = (cumul(ligne).at(-1) ?? 0) / (brut.at(-1) || 1);
  const d = brut.map((x) => x * facteur);
  const demandes = emprises(ligne, 50, 25_000).flatMap((e) => COUCHES.map((c) => [e, ...c] as const));
  const zones = new Map<string, Zone>();
  await parLots(demandes, async ([e, couche, type]) => {
    for (const entite of (await lire(couche, e)).features) {
      const id = String(entite.properties.id_mnhn);
      if (zones.has(id)) continue; // grand parc, renvoyé pour chaque morceau du parcours
      const z = versZone(entite, type, points, d);
      if (z) zones.set(id, z);
    }
  });
  return [...zones.values()].sort((a, b) => a.passages[0]!.de - b.passages[0]!.de);
}
