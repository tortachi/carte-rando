// Sentiers balisés d'OpenStreetMap (ODbL), par Waymarked Trails : utile pour les GR.
import type { Position, Trace } from '../../types';
import { chainerDansLOrdre } from '../geo';
import { lireJson } from '../http';
import type { Resultat } from './ign';

const API = 'https://hiking.waymarkedtrails.org/api/v1';

interface Noeud {
  geometry?: { coordinates: [number, number][] };
  main?: Noeud[];
  ways?: Noeud[];
}

const json = <T>(url: string): Promise<T> => lireJson<T>(url, 'Waymarked Trails');

export async function chercherWaymarked(texte: string): Promise<Resultat[]> {
  const { results } = await json<{ results: { id: number; ref?: string; name?: string; group?: string; symbol_id?: string; itinerary?: string[] }[] }>(
    `${API}/list/search?query=${encodeURIComponent(texte)}&limit=100&locale=fr`,
  );
  return results.map((r) => ({
    id: String(r.id),
    // Le numéro d'abord : c'est lui que l'on cherche, et le nom est parfois dans une autre langue.
    nom: r.name ? (r.ref && !r.name.includes(r.ref) ? `${r.ref} · ${r.name}` : r.name) : (r.ref ?? `Itinéraire ${r.id}`),
    source: 'waymarked',
    detail: [r.itinerary && r.itinerary.length > 1 ? `${r.itinerary[0]} → ${r.itinerary.at(-1)}` : '', 'OpenStreetMap'].filter(Boolean).join(' · '),
    ...(r.ref ? { ref: r.ref } : {}),
    // Balisage national ou régional (GR, GRP) : des itinéraires de plusieurs jours ; local : le plus souvent une journée.
    duree: /^(INT|NAT|REG)$/.test(r.group ?? '') ? 'longue' : 'courte',
    grand: r.group === 'NAT' || r.group === 'INT',
    // Le dessin du balisage diffère : « empty_white-upper_red-lower » pour les GR français. Comparé à la position réelle sur 22 numéros.
    // Outre-mer (GR R1, GR G1…), le balisage est décrit de la même façon qu'en Espagne.
    etranger: /^osmc_[A-Z]+_white_red-lower/.test(r.symbol_id ?? '') && !/^GR ?[RG]\d/i.test(r.ref ?? ''),
  }));
}

/** L'API donne des coordonnées en projection Web Mercator. */
function depuisMercator([x, y]: [number, number]): Position {
  const r = 6378137;
  return [((x / r) * 180) / Math.PI, ((2 * Math.atan(Math.exp(y / r)) - Math.PI / 2) * 180) / Math.PI];
}

/** Tronçons de l'itinéraire principal, dans l'ordre ; les variantes sont ignorées. */
export function troncons(noeud: Noeud, sortie: Position[][] = []): Position[][] {
  if (noeud.geometry) sortie.push(noeud.geometry.coordinates.map(depuisMercator));
  for (const n of [...(noeud.main ?? []), ...(noeud.ways ?? [])]) troncons(n, sortie);
  return sortie;
}

export async function traceWaymarked(id: string): Promise<Trace> {
  const d = await json<{ name?: string; ref?: string; route: Noeud }>(`${API}/details/relation/${Number(id)}?locale=fr`);
  const morceaux = chainerDansLOrdre(troncons(d.route));
  if (!morceaux.length) throw new Error('Tracé vide.');
  return { nom: d.name ?? d.ref ?? `Itinéraire ${id}`, source: 'waymarked', morceaux, ...(d.ref ? { ref: d.ref } : {}) };
}
