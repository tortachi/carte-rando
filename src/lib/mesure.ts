// Mesurer sur la carte : distance à vol d'oiseau, direction et écart d'altitude entre des points touchés.
import type { Position } from '../types';
import { distance, longueur } from './geo';
import { azimutVers } from './panorama';
import { versOu } from './pentes';
import { formaterDistance } from './temps';

const precis = (m: number): string => (m < 1000 ? `${Math.round(m / 5) * 5} m` : formaterDistance(m));

/** `ici` : ma position, d'où l'on mesure tant qu'un seul point est touché. `altitudes` : dans l'ordre des points. */
export function direMesure(points: Position[], altitudes: (number | null | undefined)[], ici: Position | null): string[] {
  const dernier = points.at(-1);
  if (!dernier) return [];
  const alt = altitudes[points.length - 1];
  const lignes = [alt === undefined ? 'Altitude : lecture…' : alt === null ? 'Altitude inconnue ici' : `Altitude : ${Math.round(alt)} m environ`];
  const avant = points.at(-2);
  if (!avant) return ici ? [...lignes, `De ma position : ${precis(distance(ici, dernier))}, ${versOu(azimutVers(ici, dernier))}`] : lignes;
  const altAvant = altitudes[points.length - 2];
  const ecart = alt == null || altAvant == null ? '' : `, ${alt >= altAvant ? '+' : '−'} ${Math.abs(Math.round(alt - altAvant))} m`;
  lignes.push(`Du point précédent : ${precis(distance(avant, dernier))}, ${versOu(azimutVers(avant, dernier))}${ecart}`);
  if (points.length > 2) lignes.push(`En tout : ${precis(longueur(points))}`);
  return lignes;
}
