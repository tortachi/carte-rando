// Épiceries, boulangeries, restaurants et cafés d'OpenStreetMap (ODbL), lus par l'API Overpass : l'IGN ne les recense pas.
import type { Commerce, Lieu, PoiSurTrace, Position, Service, Transport } from '../../types';
import { avecPassages, idLieu } from '../passages';
import { creerProche } from './bdtopo';
import { ajouterContacts, criteresContacts } from './contacts';
import { criteresEau, trierEau } from './eau';
import { criteresEtranger, trierEtranger } from './etranger';
import { ficheLe, idOsm, interrogerOverpass, lieuDe, telephoneDe, type Element } from './overpass';
import { criteresServices, trierServices } from './services';
import { criteresArrets, trierArrets } from './transports';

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

export function versCommerce(e: Element, proche: ReturnType<typeof creerProche>): Commerce | null {
  const t = e.tags ?? {};
  const nature = NATURES[t.shop ?? ''] ?? NATURES[t.amenity ?? ''];
  const position = lieuDe(e);
  if (!nature || !position) return null;
  // Fermé pour de bon, ou réservé à des clients particuliers.
  if (/^(closed|off)$/i.test(t.opening_hours ?? '') || /^(private|no|customers)$/.test(t.access ?? '')) return null;
  const ici = proche(position);
  if (!ici || ici.ecart > MARGE) return null;
  const tel = telephoneDe(t);
  const majLe = ficheLe(e);
  return {
    id: idOsm(e), nom: t.name?.trim() || nature[1][0]!.toUpperCase() + nature[1].slice(1), type: nature[0], nature: nature[1], position, ...ici,
    ...(t.opening_hours ? { horaires: t.opening_hours } : {}),
    ...(tel ? { tel } : {}),
    ...(majLe ? { majLe } : {}),
  };
}

/** Critères de recherche dans un cadre « sud,ouest,nord,est ». */
const criteres = (cadre: string): string[] => [`nwr[shop${choix(MAGASINS)}](${cadre});`, `nwr[amenity${choix(REPAS)}](${cadre});`];

/** Les commerces seuls, de tout le parcours ou d'une `portion` : la demande est alors bien plus légère. */
export async function commercesLeLong(ligne: Position[], portion?: { de: number; a: number }): Promise<Commerce[]> {
  return trierCommerces(await interrogerOverpass(ligne, MARGE, criteres, portion), ligne);
}

/** Commerces, arrêts de car, eau potable et contacts des hébergements de tout le parcours, en une seule demande. */
export async function achatsEtArrets(ligne: Position[]): Promise<{ commerces: Commerce[]; services: Service[]; arrets: Transport[]; eaux: Lieu[]; avecContacts: (pois: PoiSurTrace[]) => PoiSurTrace[] }> {
  const elements = await interrogerOverpass(ligne, MARGE, (cadre) => [...criteres(cadre), ...criteresServices(cadre), ...criteresArrets(cadre), ...criteresEau(cadre), ...criteresContacts(cadre)]);
  return { commerces: trierCommerces(elements, ligne), services: trierServices(elements, ligne), arrets: trierArrets(elements, ligne), eaux: trierEau(elements, ligne), avecContacts: (pois) => ajouterContacts(pois, elements) };
}

/** Le numéro d'OpenStreetMap ne change pas d'un passage à l'autre : il sert aux signalements. */
export const passagesCommerces = (ligne: Position[], commerces: Commerce[]): Commerce[] => {
  const uniques = new Map<string, Commerce>();
  for (const c of commerces) if (!uniques.has(c.id)) uniques.set(c.id, c);
  return avecPassages(ligne, [...uniques.values()]).map((c) => ({ ...c, id: idLieu(c.id) }));
};

export function trierCommerces(elements: Element[], ligne: Position[]): Commerce[] {
  const proche = creerProche(ligne, MARGE);
  const gardes = new Map<string, Commerce>();
  for (const e of elements) {
    const c = versCommerce(e, proche);
    if (c) gardes.set(c.id, c);
  }
  return passagesCommerces(ligne, [...gardes.values()]);
}

/** À l'étranger, tout est lu en une seule demande : commerces, hébergements, eau et lieux à voir. */
export async function toutLeLong(ligne: Position[]): Promise<{ commerces: Commerce[]; services: Service[]; pois: PoiSurTrace[]; lieux: Lieu[]; arrets: Transport[] }> {
  const elements = await interrogerOverpass(ligne, MARGE, (cadre) => [...criteres(cadre), ...criteresServices(cadre), ...criteresEtranger(cadre), ...criteresArrets(cadre, true)]);
  return { commerces: trierCommerces(elements, ligne), services: trierServices(elements, ligne), arrets: trierArrets(elements, ligne), ...trierEtranger(elements, ligne) };
}
