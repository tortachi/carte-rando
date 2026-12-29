// Profil altimétrique : altitudes du GPX si elles existent, sinon modèle de terrain de l'IGN.
import type { PointProfil, Position } from '../types';
import { cumul, echantillonner } from './geo';

const URL_ALTI = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json';

export function profilDepuisAltitudes(ligne: Position[], altitudes: (number | null)[]): PointProfil[] {
  const d = cumul(ligne);
  return d.map((x, i) => ({ d: x, alt: altitudes[i] ?? null }));
}

export async function profilIgn(ligne: Position[]): Promise<PointProfil[]> {
  const total = cumul(ligne).at(-1) ?? 0;
  const points = echantillonner(ligne, Math.max(50, total / 3000));
  const distances = cumul(points);
  // Les distances sont mesurées sur les échantillons, puis ramenées à la longueur réelle.
  const facteur = total / (distances.at(-1) || 1);
  const profil: PointProfil[] = [];
  for (let i = 0; i < points.length; i += 100) {
    const lot = points.slice(i, i + 100);
    const q = new URLSearchParams({
      lon: lot.map((p) => p[0].toFixed(6)).join('|'),
      lat: lot.map((p) => p[1].toFixed(6)).join('|'),
      resource: 'ign_rge_alti_wld',
      zonly: 'true',
    });
    const reponse = await fetch(`${URL_ALTI}?${q}`);
    if (!reponse.ok) throw new Error(`Altimétrie IGN : ${reponse.status}`);
    const { elevations } = (await reponse.json()) as { elevations: number[] };
    lot.forEach((_, j) => {
      const alt = elevations[j];
      // L'IGN répond -99999 hors de sa couverture.
      profil.push({ d: distances[i + j]! * facteur, alt: alt !== undefined && alt > -1000 ? alt : null });
    });
  }
  return profil;
}
