// Épiceries, boulangeries, restaurants et cafés d'OpenStreetMap (ODbL), lus par l'API Overpass : l'IGN ne les recense pas.
import type { Commerce, Position } from '../../types';
import { extraire } from '../geo';
import { patienter } from '../http';
import { creerProche, emprises, jourDe, type Emprise } from './bdtopo';

/** Deux serveurs publics des mêmes données. Très demandés, ils refusent souvent plus d'une demande sur deux : on alterne. */
const SERVEURS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter'];
/** Un serveur débordé demande 10 s avant d'y revenir. */
const ATTENTES_MS = import.meta.env.MODE === 'test' ? [0, 0, 0] : [1000, 10_000, 1000, 10_000, 1000, 10_000];
/** À vol d'oiseau. */
const MARGE = 1000;

const NATURES: Record<string, [type: Commerce['type'], nom: string]> = {
  convenience: ['courses', 'épicerie'], supermarket: ['courses', 'supermarché'], general: ['courses', 'magasin général'], grocery: ['courses', 'épicerie'],
  greengrocer: ['courses', 'primeur'], farm: ['courses', 'vente à la ferme'], deli: ['courses', 'épicerie fine'], cheese: ['courses', 'fromagerie'], butcher: ['courses', 'boucherie'],
  marketplace: ['courses', 'marché'],
  bakery: ['pain', 'boulangerie'], pastry: ['pain', 'pâtisserie'],
  restaurant: ['repas', 'restaurant'], fast_food: ['repas', 'restauration rapide'], cafe: ['repas', 'café'], bar: ['repas', 'bar'], pub: ['repas', 'bar'],
};
const choix = (cles: string[]) => `~"^(${cles.join('|')})$"`;
const REPAS = ['restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'marketplace'];
const MAGASINS = Object.keys(NATURES).filter((n) => !REPAS.includes(n));

interface Element {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  timestamp?: string;
  tags?: Record<string, string>;
}

export function versCommerce(e: Element, proche: ReturnType<typeof creerProche>): Commerce | null {
  const t = e.tags ?? {};
  const nature = NATURES[t.shop ?? ''] ?? NATURES[t.amenity ?? ''];
  const lat = e.lat ?? e.center?.lat;
  const lon = e.lon ?? e.center?.lon;
  if (!nature || lat === undefined || lon === undefined) return null;
  // Fermé pour de bon, ou réservé à des clients particuliers.
  if (/^(closed|off)$/i.test(t.opening_hours ?? '') || /^(private|no|customers)$/.test(t.access ?? '')) return null;
  const position: Position = [Number(lon.toFixed(6)), Number(lat.toFixed(6))];
  const ici = proche(position);
  if (!ici || ici.ecart > MARGE) return null;
  const tel = (t.phone ?? t['contact:phone'])?.split(';')[0]?.trim();
  // Un contrôle sur place compte plus que la dernière retouche de la fiche.
  const majLe = jourDe(t['check_date:opening_hours']) ?? jourDe(t.check_date) ?? jourDe(e.timestamp);
  return {
    id: `osm-${e.type}-${e.id}`, nom: t.name?.trim() || nature[1][0]!.toUpperCase() + nature[1].slice(1), type: nature[0], nature: nature[1], position, ...ici,
    ...(t.opening_hours ? { horaires: t.opening_hours } : {}),
    ...(tel && /^\+?[\d ().-]{6,20}$/.test(tel) ? { tel } : {}),
    ...(majLe ? { majLe } : {}),
  };
}

function demande(zones: Emprise[]): string {
  const lignes = zones.flatMap(([o, s, e, n]) => {
    const cadre = [s, o, n, e].map((v) => v.toFixed(4)).join(',');
    return [`nwr[shop${choix(MAGASINS)}](${cadre});`, `nwr[amenity${choix(REPAS)}](${cadre});`];
  });
  return `[out:json][timeout:25];(${lignes.join('')});out center meta;`;
}

async function interrogerOverpass(texte: string): Promise<Element[]> {
  let erreur: unknown;
  for (let essai = 0; essai <= ATTENTES_MS.length; essai++) {
    if (essai) await patienter(ATTENTES_MS[essai - 1]!);
    try {
      const r = await fetch(SERVEURS[essai % SERVEURS.length]!, { method: 'POST', body: new URLSearchParams({ data: texte }), signal: AbortSignal.timeout(35_000) });
      if (!r.ok) throw new Error(`OpenStreetMap : ${r.status}`);
      const corps = (await r.json()) as { elements: Element[]; remark?: string };
      // Réponse « 200 » mais coupée en route : une liste incomplète ferait croire qu'il n'y a rien.
      if (corps.remark) throw new Error('OpenStreetMap : réponse incomplète');
      return corps.elements;
    } catch (e) {
      erreur = e;
      if (!navigator.onLine) break;
    }
  }
  throw erreur;
}

/** Tout le parcours, ou seulement une `portion` : la demande est alors bien plus légère. */
export async function commercesLeLong(ligne: Position[], portion?: { de: number; a: number }): Promise<Commerce[]> {
  const proche = creerProche(ligne, MARGE);
  const elements = await interrogerOverpass(demande(emprises(portion ? extraire(ligne, portion.de, portion.a) : ligne, MARGE, 10_000)));
  const gardes = new Map<string, Commerce>();
  for (const e of elements) {
    const c = versCommerce(e, proche);
    if (c) gardes.set(c.id, c);
  }
  return [...gardes.values()].sort((a, b) => a.d - b.d);
}
