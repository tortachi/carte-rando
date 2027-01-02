// Demandes aux serveurs publics d'OpenStreetMap (API Overpass, ODbL), et lecture de ce que leurs fiches ont en commun.
import type { Poi, Position } from '../../types';
import { extraire } from '../geo';
import { patienter } from '../http';
import { emprises, jourDe } from './bdtopo';

/** Deux serveurs publics des mêmes données. Très demandés, ils refusent souvent plus d'une demande sur deux : on alterne. */
const SERVEURS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'];
/** Un serveur débordé demande 10 s avant d'y revenir. */
const ATTENTES_MS = import.meta.env.MODE === 'test' ? [0, 0, 0] : [1000, 10_000, 1000, 10_000, 1000, 10_000];
export interface Element {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  /** Tracé, quand il est demandé ; un point hors du cadre peut être nul. */
  geometry?: ({ lat: number; lon: number } | null)[];
  /** Ce que suit un itinéraire. */
  members?: { type: string; ref: number }[];
  timestamp?: string;
  tags?: Record<string, string>;
}

const PREFIXE = 'osm-';
export const idOsm = (e: Element): string => `${PREFIXE}${e.type}-${e.id}`;
export const vientDOsm = (x: { id: string }): boolean => x.id.startsWith(PREFIXE);

export function lieuDe(e: Element): Position | null {
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  return lat === undefined || lon === undefined ? null : [Number(lon.toFixed(6)), Number(lat.toFixed(6))];
}

export function telephoneDe(t: Record<string, string>): string | undefined {
  const tel = (t.phone ?? t['contact:phone'])?.split(';')[0]?.trim();
  return tel && /^\+?[\d ().-]{6,20}$/.test(tel) ? tel : undefined;
}

/** Numéros d'un hébergement : ceux de sa fiche, sinon celui d'OpenStreetMap. */
export const telephonesDe = (p: Pick<Poi, 'fiche'>): string[] =>
  p.fiche?.telephones.length ? p.fiche.telephones : p.fiche?.osm?.tel ? [p.fiche.osm.tel] : [];

/** Un contrôle sur place compte plus que la dernière retouche de la fiche. */
export const ficheLe = (e: Element): string | undefined =>
  jourDe(e.tags?.['check_date:opening_hours']) ?? jourDe(e.tags?.check_date) ?? jourDe(e.timestamp);

/** `texte` : la demande sans son en-tête. Peu de temps et de mémoire réservés (32 Mo) : un serveur chargé accepte plus volontiers. */
export async function demander(texte: string): Promise<Element[]> {
  let erreur: unknown;
  for (let essai = 0; essai <= ATTENTES_MS.length; essai++) {
    if (essai) await patienter(ATTENTES_MS[essai - 1]!);
    try {
      const r = await fetch(SERVEURS[essai % SERVEURS.length]!, { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:25][maxsize:33554432];${texte}` }), signal: AbortSignal.timeout(35_000) });
      if (!r.ok) throw new Error(`OpenStreetMap : ${r.status}`);
      const corps = (await r.json()) as { elements: Element[]; remark?: string };
      // Réponse « 200 » mais coupée en route : une liste incomplète ferait croire qu'il n'y a rien.
      if (corps.remark) throw new Error('OpenStreetMap : réponse incomplète');
      if (!Array.isArray(corps.elements)) throw new Error('OpenStreetMap : réponse illisible');
      return corps.elements;
    } catch (e) {
      erreur = e;
      if (!navigator.onLine) break;
    }
  }
  throw erreur;
}

/** Objets qui répondent aux `criteres` près du parcours, ou d'une `portion` seulement. */
export function interrogerOverpass(ligne: Position[], marge: number, criteres: (cadre: string) => string[], portion?: { de: number; a: number }, sortie: 'center meta' | 'geom' = 'center meta'): Promise<Element[]> {
  const zones = emprises(portion ? extraire(ligne, portion.de, portion.a) : ligne, marge, 10_000);
  const lignes = zones.flatMap(([o, s, e, n]) => criteres([s, o, n, e].map((v) => v.toFixed(4)).join(',')));
  return demander(`(${lignes.join('')});out ${sortie};`);
}
