// Itinéraires de randonnée de la BD TOPO (IGN, Licence Ouverte), lus par le service WFS de la Géoplateforme.
import type { Position, Trace } from '../../types';
import { assembler } from '../geo';

const WFS = 'https://data.geopf.fr/wfs/ows';
const PEDESTRE = "nature='Itinéraire de randonnée pédestre'";

export interface Resultat {
  id: string;
  nom: string;
  source: 'ign' | 'waymarked';
  detail: string;
}

interface Entite {
  properties: { cleabs: string; toponyme: string | null };
  geometry: { type: string; coordinates: number[][][] } | null;
}

async function wfs(filtre: string, extra: Record<string, string>): Promise<Entite[]> {
  const q = new URLSearchParams({
    SERVICE: 'WFS',
    VERSION: '2.0.0',
    REQUEST: 'GetFeature',
    TYPENAMES: 'BDTOPO_V3:itineraire_autre',
    outputFormat: 'application/json',
    SRSNAME: 'CRS:84',
    CQL_FILTER: filtre,
    ...extra,
  });
  const reponse = await fetch(`${WFS}?${q}`);
  if (!reponse.ok) throw new Error(`Recherche IGN : ${reponse.status}`);
  return ((await reponse.json()) as { features: Entite[] }).features;
}

export async function chercherIgn(texte: string): Promise<Resultat[]> {
  const motif = texte.replaceAll("'", "''");
  const entites = await wfs(`${PEDESTRE} AND toponyme ILIKE '%${motif}%'`, {
    propertyName: 'cleabs,toponyme',
    count: '40',
  });
  return entites.map(({ properties: p }) => ({
    id: p.cleabs,
    nom: p.toponyme ?? 'Itinéraire sans nom',
    source: 'ign',
    detail: 'IGN BD TOPO',
  }));
}

export async function traceIgn(id: string): Promise<Trace> {
  const [entite] = await wfs(`cleabs='${id.replaceAll("'", "''")}'`, { count: '1' });
  if (!entite?.geometry) throw new Error('Itinéraire introuvable.');
  const troncons = entite.geometry.coordinates.map((l) => l.map(([lon, lat]): Position => [lon!, lat!]));
  return { nom: entite.properties.toponyme ?? 'Itinéraire IGN', source: 'ign', morceaux: assembler(troncons) };
}
