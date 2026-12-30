// Montagnes vues tout autour d'un point : crêtes par distance et sommets visibles, d'après le relief gardé. Sans réseau.
import type { Position, Sommet } from '../types';
import { distance } from './geo';
import type { Relief } from './relief';

/** Le relief n'est gardé que jusqu'à cette distance du parcours. */
export const PORTEE_M = 20_000;
const RAD = Math.PI / 180;
/** Un point de crête tous les demi-degrés. */
export const PAS = 0.5;
export const RAYONS = 360 / PAS;
/** Fin de chaque plan, du plus proche au plus lointain. */
export const PLANS_M = [1500, 5000, 10_000, PORTEE_M];
/** On est dessus, ou presque : il n'y a rien à montrer du doigt. */
const ICI_M = 150;
/** Le relief à 150 m près arrondit les crêtes : un sommet caché de moins que cela est sans doute visible. */
const TOLERANCE = 0.2;

export interface SommetVu extends Sommet {
  azimut: number;
  metres: number;
  /** Hauteur au-dessus de l'horizontale, en degrés. */
  hauteur: number;
}

export interface Panorama {
  /** Pour chaque plan, hauteur en degrés de tout ce qui est plus proche que sa limite, du nord vers l'est. */
  cretes: Float32Array[];
  sommets: SommetVu[];
}

/** Direction de `a` vers `b`, en degrés depuis le nord. */
export function azimutVers(a: Position, b: Position): number {
  const [p, q, dl] = [a[1] * RAD, b[1] * RAD, (b[0] - a[0]) * RAD];
  return (Math.atan2(Math.sin(dl) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(dl)) / RAD + 360) % 360;
}

/** Tangente de l'angle sous lequel on voit une altitude : hauteur des yeux 2 m, Terre courbe, moins la réfraction. */
const pente = (alt: number, sol: number, m: number): number => (alt - sol - 2 - (0.87 * m * m) / 12_742_000) / m;
const degres = (t: number): number => Math.atan(t) / RAD;

/** Suit le terrain dans une direction, jusqu'à `fin` ; `voir` reçoit la distance et la pente la plus haute jusque-là. */
function suivre(relief: Relief, p: Position, sol: number, azimut: number, fin: number, voir?: (m: number, haut: number) => void): number {
  const parLat = Math.cos(azimut * RAD) / 111_320;
  const parLon = Math.sin(azimut * RAD) / (111_320 * Math.cos(p[1] * RAD));
  let haut = -Infinity;
  for (let m = 60; m <= fin; m += Math.max(30, m * 0.02)) {
    const alt = relief.altitude([p[0] + m * parLon, p[1] + m * parLat]);
    if (alt !== null) haut = Math.max(haut, pente(alt, sol, m));
    voir?.(m, haut);
  }
  return haut;
}

/** Null sans relief connu à cet endroit. */
export async function calculerPanorama(relief: Relief, p: Position, sommets: Sommet[]): Promise<Panorama | null> {
  const sol = relief.altitude(p);
  if (sol === null) return null;
  // Laisse l'écran répondre pendant le calcul.
  const souffler = () => new Promise((ok) => setTimeout(ok));
  const cretes = PLANS_M.map(() => new Float32Array(RAYONS));
  for (let i = 0; i < RAYONS; i++) {
    if (i % 40 === 39) await souffler();
    const hauts = PLANS_M.map(() => -Infinity);
    suivre(relief, p, sol, i * PAS, PORTEE_M, (m, haut) => PLANS_M.forEach((limite, k) => { if (m <= limite) hauts[k] = haut; }));
    hauts.forEach((h, k) => { cretes[k]![i] = h === -Infinity ? 0 : degres(h); });
  }
  const vus: SommetVu[] = [];
  for (const [i, s] of sommets.entries()) {
    if (i % 100 === 99) await souffler();
    const metres = distance(p, s.position);
    if (metres < ICI_M || metres > PORTEE_M) continue;
    const azimut = azimutVers(p, s.position);
    const hauteur = degres(pente(s.alt, sol, metres));
    // On s'arrête avant le sommet : ses propres pentes ne le cachent pas.
    const devant = suivre(relief, p, sol, azimut, metres - Math.max(250, metres * 0.03));
    if (devant === -Infinity || hauteur >= degres(devant) - TOLERANCE) vus.push({ ...s, azimut, metres, hauteur });
  }
  return { cretes, sommets: vus.sort((a, b) => a.azimut - b.azimut) };
}

const ecartAngle = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

/** Les noms qui tiennent côte à côte sur le dessin : les plus importants selon l'IGN d'abord, puis les plus hauts dans le ciel. */
export function choisirNoms(sommets: SommetVu[], ecartMin: number): SommetVu[] {
  const gardes: SommetVu[] = [];
  for (const s of [...sommets].sort((a, b) => a.rang - b.rang || b.hauteur - a.hauteur))
    if (gardes.every((g) => ecartAngle(g.azimut, s.azimut) >= ecartMin)) gardes.push(s);
  return gardes;
}
