// Itinéraires de randonnée de la BD TOPO (IGN, Licence Ouverte), lus par le service WFS de la Géoplateforme.
import type { Position, Trace } from '../../types';
import { assembler } from '../geo';
import { lireJson } from '../http';
import { jourDe } from './bdtopo';

const WFS = 'https://data.geopf.fr/wfs/ows';
const PEDESTRE = "nature='Itinéraire de randonnée pédestre'";

export interface Resultat {
  id: string;
  nom: string;
  source: 'ign' | 'waymarked';
  detail: string;
  /** « GR 107 », quand la source le donne à part du nom. */
  ref?: string;
  /** Itinéraire national ou international. */
  grand?: boolean;
  /** D'après le balisage ou les kilomètres du nom ; indéfini si rien ne le dit. */
  duree?: 'longue' | 'courte';
  /** Balisé à l'espagnole : Espagne, Andorre, Portugal… */
  etranger?: boolean;
}

interface Entite {
  properties: { cleabs: string; toponyme: string | null; date_modification?: string; date_creation?: string };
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
  return (await lireJson<{ features: Entite[] }>(`${WFS}?${q}`, 'Recherche IGN')).features;
}

/** « … - 3.4 km » : au-delà de 25 km, il faut plus d'une journée. L'IGN ne donne rien d'autre. */
export function dureeDuNom(nom: string): Pick<Resultat, 'duree'> {
  const km = /(\d+(?:[.,]\d+)?) ?km\b/i.exec(nom)?.[1];
  if (km) return { duree: Number(km.replace(',', '.')) > 25 ? 'longue' : 'courte' };
  if (/\bGRP?\b|grande traversée/i.test(nom)) return { duree: 'longue' };
  return /^(PR\b|circuit|sentier|promenade|autour|boucle|balade)/i.test(nom) ? { duree: 'courte' } : {};
}

export async function chercherIgn(texte: string): Promise<Resultat[]> {
  const motif = texte.replaceAll("'", "''");
  const entites = await wfs(`${PEDESTRE} AND toponyme ILIKE '%${motif}%'`, {
    propertyName: 'cleabs,toponyme',
    count: '40',
  });
  return entites.map(({ properties: p }) => ({
    ...dureeDuNom(p.toponyme ?? ''),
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
  const majLe = jourDe(entite.properties.date_modification) ?? jourDe(entite.properties.date_creation);
  return { nom: entite.properties.toponyme ?? 'Itinéraire IGN', source: 'ign', morceaux: assembler(troncons), ...(majLe ? { majLe } : {}) };
}
