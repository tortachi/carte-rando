// Trouver un lieu par son nom (géocodage de l'IGN) pour y amener la carte.
import type { Position } from '../../types';
import { lireJson } from '../http';

export interface Toponyme {
  nom: string;
  detail: string;
  position: Position;
}

interface Reponse {
  features: { geometry: { coordinates: Position }; properties: { toponym?: string; category?: string[]; city?: string[]; postcode?: string[] } }[];
}

export async function chercherLieu(texte: string): Promise<Toponyme[]> {
  const q = new URLSearchParams({ q: texte.trim().slice(0, 100), index: 'poi', limit: '6' });
  const { features } = await lireJson<Reponse>(`https://data.geopf.fr/geocodage/search?${q}`, 'Recherche de lieu');
  return features.flatMap(({ geometry, properties: p }) => {
    if (!p.toponym) return [];
    const nature = p.category?.includes('commune') ? 'commune' : p.category?.[0];
    const ville = p.city?.[0] !== p.toponym ? p.city?.[0] : undefined;
    return [{ nom: p.toponym, detail: [nature, ville, p.postcode?.[0]?.slice(0, 2)].filter(Boolean).join(' · '), position: geometry.coordinates }];
  });
}
