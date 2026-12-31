// Les sentiers autour du parcours, gardés serrés sur le téléphone : quelques Mo au plus pour une grande traversée.
import type { Position } from '../types';
import type { Troncon } from './sources/boucles';

export interface SentiersGardes {
  /** Longitude et latitude de chaque point, en millionièmes de degré : les bouts doivent se retrouver exactement. */
  points: Int32Array;
  /** Altitude de chaque point, en mètres. */
  altitudes: Int16Array;
  /** Rang du point qui suit le dernier de chaque tronçon. */
  fins: Uint32Array;
  /** Gêne du tronçon ; négative pour une route. */
  genes: Float32Array;
}

const INCONNUE = -32768;

export function compacter(troncons: Troncon[]): SentiersGardes {
  const n = troncons.reduce((s, t) => s + t.points.length, 0);
  const g: SentiersGardes = { points: new Int32Array(2 * n), altitudes: new Int16Array(n), fins: new Uint32Array(troncons.length), genes: new Float32Array(troncons.length) };
  let k = 0;
  troncons.forEach((t, i) => {
    t.points.forEach((p, j) => {
      g.points[2 * k] = Math.round(p[0] * 1e6);
      g.points[2 * k + 1] = Math.round(p[1] * 1e6);
      const alt = t.altitudes[j];
      g.altitudes[k++] = alt == null ? INCONNUE : Math.round(alt);
    });
    g.fins[i] = k;
    g.genes[i] = t.sentier ? t.gene : -t.gene;
  });
  return g;
}

export function decompacter({ points, altitudes, fins, genes }: SentiersGardes): Troncon[] {
  return Array.from(fins, (fin, i) => {
    const de = i ? fins[i - 1]! : 0;
    const rangs = Array.from({ length: fin - de }, (_, k) => de + k);
    return {
      points: rangs.map((k): Position => [points[2 * k]! / 1e6, points[2 * k + 1]! / 1e6]),
      altitudes: rangs.map((k) => (altitudes[k] === INCONNUE ? null : altitudes[k]!)),
      gene: Math.abs(genes[i]!), sentier: genes[i]! > 0,
    };
  });
}
