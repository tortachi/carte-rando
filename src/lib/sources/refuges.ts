// Refuges, gîtes, cabanes et points d'eau de refuges.info (CC BY-SA).
import type { Poi, PoiSurTrace, Position } from '../../types';
import { projeter } from '../geo';

interface Fiche {
  id: number;
  geometry: { coordinates: Position };
  properties: {
    nom: string;
    lien?: string;
    type?: { valeur?: string };
    coord?: { alt?: number };
    places?: { valeur?: number };
    etat?: { valeur?: string };
  };
}

/** Détruit ou fermé : à ne jamais proposer pour la nuit ni pour l'eau. */
export const horsService = (f: Fiche): boolean => /^(détruit|fermé)/i.test(f.properties.etat?.valeur ?? '');

export function versPoi(f: Fiche): Poi {
  const p = f.properties;
  const valeur = p.type?.valeur ?? 'abri';
  const eau = valeur === "point d'eau";
  return {
    id: String(f.id),
    nom: p.nom,
    type: eau ? 'eau' : 'refuge',
    detail: [valeur, p.coord?.alt && `${p.coord.alt} m`, !eau && p.places?.valeur && `${p.places.valeur} places`, p.etat?.valeur]
      .filter(Boolean)
      .join(' · '),
    position: f.geometry.coordinates,
    ...(p.lien?.startsWith('https://www.refuges.info/') ? { lien: p.lien } : {}),
  };
}

/** Points situés à moins de `marge` mètres du tracé, dans l'ordre de marche. */
export async function poisLeLong(ligne: Position[], marge = 500): Promise<PoiSurTrace[]> {
  const lons = ligne.map((p) => p[0]);
  const lats = ligne.map((p) => p[1]);
  const m = marge / 70_000;
  const bbox = [Math.min(...lons) - m, Math.min(...lats) - m, Math.max(...lons) + m, Math.max(...lats) + m]
    .map((v) => v.toFixed(4))
    .join(',');
  const reponse = await fetch(
    `https://www.refuges.info/api/bbox?bbox=${bbox}&type_points=cabane,refuge,gite,pt_eau&nb_points=all&detail=simple&format=geojson`,
  );
  if (!reponse.ok) throw new Error(`refuges.info : ${reponse.status}`);
  const { features } = (await reponse.json()) as { features: Fiche[] };
  return features
    .filter((f) => !horsService(f))
    .map((f) => {
      const poi = versPoi(f);
      return { ...poi, ...projeter(ligne, poi.position) };
    })
    .filter((p) => p.ecart <= marge)
    .sort((a, b) => a.d - b.d);
}
