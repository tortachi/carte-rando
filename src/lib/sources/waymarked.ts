// Sentiers balisés d'OpenStreetMap (ODbL), par Waymarked Trails : utile pour les GR.
import type { Position, Trace } from '../../types';
import { chainerDansLOrdre } from '../geo';
import type { Resultat } from './ign';

const API = 'https://hiking.waymarkedtrails.org/api/v1';

interface Noeud {
  geometry?: { coordinates: [number, number][] };
  main?: Noeud[];
  ways?: Noeud[];
}

async function json<T>(url: string): Promise<T> {
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(`Waymarked Trails : ${reponse.status}`);
  return (await reponse.json()) as T;
}

export async function chercherWaymarked(texte: string): Promise<Resultat[]> {
  const { results } = await json<{ results: { id: number; ref?: string; name?: string }[] }>(
    `${API}/list/search?query=${encodeURIComponent(texte)}&limit=40`,
  );
  return results.map((r) => ({
    id: String(r.id),
    nom: r.name ?? r.ref ?? `Itinéraire ${r.id}`,
    source: 'waymarked',
    detail: r.ref ? `${r.ref} · OpenStreetMap` : 'OpenStreetMap',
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
  const d = await json<{ name?: string; ref?: string; route: Noeud }>(`${API}/details/relation/${Number(id)}`);
  const morceaux = chainerDansLOrdre(troncons(d.route));
  if (!morceaux.length) throw new Error('Tracé vide.');
  return { nom: d.name ?? d.ref ?? `Itinéraire ${id}`, source: 'waymarked', morceaux, ...(d.ref ? { ref: d.ref } : {}) };
}
