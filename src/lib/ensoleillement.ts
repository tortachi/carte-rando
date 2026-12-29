// Soleil ou ombre portée du relief pendant une étape. Ne connaît ni les nuages ni la forêt.
import type { PointProfil, Position, Reglages } from '../types';
import { cumul, echantillonner } from './geo';
import type { Relief } from './relief';
import { PART_PAUSES, tempsRestant } from './temps';

const RAD = Math.PI / 180;
const PORTEE_M = 20_000;

/** Azimut (depuis le nord, vers l'est) et hauteur du soleil, en degrés (formules NOAA). */
export function positionSoleil([lon, lat]: Position, date: Date): { azimut: number; hauteur: number } {
  const t = (date.getTime() / 86_400_000 + 2440587.5 - 2451545) / 36525;
  const L = 280.46646 + t * (36000.76983 + t * 0.0003032);
  const M = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * RAD;
  const C = (1.914602 - t * 0.004817) * Math.sin(M) + 0.019993 * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const lambda = (L + C - 0.00569) * RAD;
  const eps = (23.43929 - 0.0130042 * t) * RAD;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ascension = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / RAD;
  const sideral = 280.46061837 + 360.98564736629 * (t * 36525);
  const h = (((sideral + lon - ascension) % 360) + 540) % 360 - 180;
  const [H, phi] = [h * RAD, lat * RAD];
  const hauteur = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const azimut = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / RAD + 180;
  return { azimut, hauteur: hauteur / RAD };
}

/** Hauteur, en degrés, du relief vu depuis `p` dans une direction ; null sans relief connu à cet endroit. */
export function horizon(relief: Relief, p: Position, azimut: number): number | null {
  const sol = relief.altitude(p);
  if (sol === null) return null;
  const [sin, cos] = [Math.sin(azimut * RAD), Math.cos(azimut * RAD)];
  const parLat = 1 / 111_320;
  const parLon = parLat / Math.cos(p[1] * RAD);
  let pente = -Infinity;
  for (let m = 60; m <= PORTEE_M; m += Math.max(40, m * 0.03)) {
    const alt = relief.altitude([p[0] + m * sin * parLon, p[1] + m * cos * parLat]);
    // Courbure de la Terre, moins la réfraction ; 2 m : hauteur des yeux.
    if (alt !== null) pente = Math.max(pente, (alt - sol - 2 - (0.87 * m * m) / 12_742_000) / m);
  }
  return pente === -Infinity ? 0 : Math.atan(pente) / RAD;
}

export type Lumiere = 'soleil' | 'ombre' | 'nuit';

export function lumiere(relief: Relief, p: Position, date: Date): Lumiere | null {
  const s = positionSoleil(p, date);
  if (s.hauteur < -0.8) return 'nuit';
  const h = horizon(relief, p, s.azimut);
  return h === null ? null : s.hauteur > h ? 'soleil' : 'ombre';
}

export interface Ensoleillement {
  troncons: { de: number; a: number; etat: Lumiere }[];
  /** Heures de marche dans chaque état, pauses comprises. */
  heures: Record<Lumiere, number>;
  /** Dernier moment au soleil au bout de l'étape, ce jour-là. */
  dernierSoleil: Date | null;
}

export function ensoleillement(
  relief: Relief, ligne: Position[], profil: PointProfil[], de: number, a: number, depart: Date, reglages: Reglages,
): Ensoleillement | null {
  const points = echantillonner(ligne, 200);
  const d = cumul(points);
  const facteur = (cumul(ligne).at(-1) ?? 0) / (d.at(-1) || 1);
  const troncons: Ensoleillement['troncons'] = [];
  const heures: Record<Lumiere, number> = { soleil: 0, ombre: 0, nuit: 0 };
  let avant = { d: de, h: 0 };
  let fin: Position | null = null;
  for (let i = 0; i < points.length; i++) {
    const x = Math.min(a, d[i]! * facteur);
    if (x <= de) continue;
    if (avant.d >= a) break;
    const h = tempsRestant(profil, de, x, reglages).heures * (1 + PART_PAUSES);
    const etat = lumiere(relief, points[i]!, new Date(depart.getTime() + ((avant.h + h) / 2) * 3_600_000));
    if (!etat) return null;
    const dernier = troncons.at(-1);
    if (dernier?.etat === etat) dernier.a = x;
    else troncons.push({ de: avant.d, a: x, etat });
    heures[etat] += Math.max(0, h - avant.h);
    avant = { d: x, h };
    fin = points[i]!;
  }
  if (!fin) return null;
  const minuit = new Date(depart);
  minuit.setHours(23, 0, 0, 0);
  let dernierSoleil: Date | null = null;
  for (let t = minuit.getTime(); t > minuit.getTime() - 16 * 3_600_000; t -= 600_000) {
    if (positionSoleil(fin, new Date(t)).hauteur > 0 && lumiere(relief, fin, new Date(t)) === 'soleil') {
      dernierSoleil = new Date(t);
      break;
    }
  }
  return { troncons, heures, dernierSoleil };
}
