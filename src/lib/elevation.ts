// Profil altimétrique : altitudes du GPX si elles existent, sinon modèle de terrain de l'IGN.
import { noter } from './erreurs';
import type { PointProfil, Position } from '../types';
import { cumul, echantillonner, longueur } from './geo';
import { lireJson } from './http';
import { altitudesMonde } from './sources/terrarium';
import { altitudeA } from './temps';
import { loinDeFrance } from './territoires';

const URL_ALTI = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json';

export function profilDepuisAltitudes(ligne: Position[], altitudes: (number | null)[]): PointProfil[] {
  const d = cumul(ligne);
  return d.map((x, i) => ({ d: x, alt: altitudes[i] ?? null }));
}

/** Partie du profil entre deux distances, éventuellement dans l'autre sens de marche. */
export function extraireProfil(profil: PointProfil[], de: number, a: number, inverse = false): PointProfil[] {
  const partie = [
    { d: de, alt: altitudeA(profil, de) },
    ...profil.filter((p) => p.d > de && p.d < a),
    { d: a, alt: altitudeA(profil, a) },
  ].map((p) => ({ d: inverse ? a - p.d : p.d - de, alt: p.alt }));
  return inverse ? partie.reverse() : partie;
}

/** Altitudes de 100 points au plus ; null hors de la couverture de l'IGN. */
export async function altitudesIgn(lot: Position[]): Promise<(number | null)[]> {
  const q = new URLSearchParams({
    lon: lot.map((p) => p[0].toFixed(6)).join('|'),
    lat: lot.map((p) => p[1].toFixed(6)).join('|'),
    resource: 'ign_rge_alti_wld',
    zonly: 'true',
  });
  const { elevations } = await lireJson<{ elevations: number[] }>(`${URL_ALTI}?${q}`, 'Altimétrie IGN');
  // L'IGN répond -99999 hors de sa couverture.
  return lot.map((_, j) => (elevations[j] !== undefined && elevations[j]! > -1000 ? elevations[j]! : null));
}

/** Plus de la moitié du parcours à l'étranger. L'IGN lui-même le dit : pas de frontière à tenir à jour ici. */
export async function horsDeFrance(ligne: Position[]): Promise<boolean> {
  if (loinDeFrance(ligne)) return true;
  const points = echantillonner(ligne, Math.max(50, longueur(ligne) / 60)).slice(0, 100);
  const altitudes = await altitudesIgn(points);
  return altitudes.filter((a) => a === null).length > altitudes.length / 2;
}

export async function profilIgn(ligne: Position[]): Promise<PointProfil[]> {
  const total = cumul(ligne).at(-1) ?? 0;
  const points = echantillonner(ligne, Math.max(50, total / 3000));
  const distances = cumul(points);
  // Les distances sont mesurées sur les échantillons, puis ramenées à la longueur réelle.
  const facteur = total / (distances.at(-1) || 1);
  const profil: PointProfil[] = [];
  if (loinDeFrance(ligne)) {
    const altitudes = await altitudesMonde(points);
    return points.map((_, i) => ({ d: distances[i]! * facteur, alt: altitudes[i]! }));
  }
  for (let i = 0; i < points.length; i += 100) {
    const lot = points.slice(i, i + 100);
    (await altitudesIgn(lot)).forEach((alt, j) => profil.push({ d: distances[i + j]! * facteur, alt }));
  }
  // De l'autre côté d'une frontière : les altitudes mondiales comblent les trous, si elles répondent.
  const trous = profil.flatMap((p, i) => (p.alt === null ? [i] : []));
  const altitudes = trous.length ? await altitudesMonde(trous.map((i) => points[i]!)).catch((e) => (noter('altitudes hors de France', e), [])) : [];
  altitudes.forEach((alt, n) => {
    profil[trous[n]!]!.alt = alt;
  });
  return profil;
}
