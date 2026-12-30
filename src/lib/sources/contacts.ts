// Téléphone, site et horaires des hébergements d'après OpenStreetMap : l'IGN n'en donne aucun.
import type { ContactOsm, PoiSurTrace, Position } from '../../types';
import { estBivouac, estCamping } from '../etapes';
import { distance } from '../geo';
import { idLieu, nomLieu } from '../passages';
import { ficheLe, lieuDe, telephoneDe, vientDOsm, type Element } from './overpass';

const TYPES = ['alpine_hut', 'hostel', 'guest_house', 'chalet', 'camp_site'];
export const criteresContacts = (cadre: string): string[] => [`nwr[tourism~"^(${TYPES.join('|')})$"](${cadre});`];

const GENERIQUES = new Set('refuge gite gites chalet auberge camping etape sejour municipal communal intercommunal aire et de du des d la le les l en a au aux sans nom'.split(' '));
/** Les mots qui distinguent un nom : « Camping municipal du Lac » → lac. */
const mots = (nom: string): string[] =>
  [...new Set(nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((m) => m && !GENERIQUES.has(m)))];

interface Candidat {
  position: Position;
  camping: boolean;
  mots: string[];
  contact: ContactOsm;
}

function versCandidat(e: Element): Candidat | null {
  const t = e.tags ?? {};
  const position = lieuDe(e);
  if (!position || !TYPES.includes(t.tourism ?? '')) return null;
  const tel = telephoneDe(t) ?? telephoneDe({ phone: t['contact:mobile'] ?? t.mobile ?? '' });
  const brut = t.website ?? t['contact:website'] ?? '';
  const site = /^https?:\/\/\S+$/i.test(brut) ? brut : undefined;
  if (!tel && !site && !t.opening_hours) return null;
  const majLe = ficheLe(e);
  return {
    position, camping: t.tourism === 'camp_site', mots: mots(t.name ?? ''),
    contact: { nom: t.name?.trim() || 'sans nom', ...(tel ? { tel } : {}), ...(site ? { site } : {}), ...(t.opening_hours ? { horaires: t.opening_hours } : {}), ...(majLe ? { majLe } : {}) },
  };
}

/** Un mauvais numéro est pire que pas de numéro : le même nom, ou le même endroit quand l'un des deux n'a pas de nom. */
function trouver(p: PoiSurTrace, candidats: Candidat[]): ContactOsm | undefined {
  const camping = estCamping(p);
  const ici = mots(nomLieu(p.nom));
  const proches = candidats.filter((c) => c.camping === camping).map((c) => ({ c, m: distance(c.position, p.position) })).filter((x) => x.m < 1000).sort((a, b) => a.m - b.m);
  const compris = (a: string[], b: string[]) => a.length > 0 && a.every((m) => b.includes(m));
  const memeNom = proches.find(({ c }) => compris(ici, c.mots) && compris(c.mots, ici)) ?? proches.find(({ c, m }) => m < 100 && (compris(ici, c.mots) || compris(c.mots, ici)));
  if (memeNom) return memeNom.c.contact;
  const colles = proches.filter((x) => x.m < (camping ? 150 : 40));
  // Deux noms différents : ce sont sans doute deux maisons voisines.
  return colles.length === 1 && (!ici.length || !colles[0]!.c.mots.length) ? colles[0]!.c.contact : undefined;
}

/** Les hébergements avec leur contact ; ceux qui n'en ont plus dans OpenStreetMap le perdent. */
export function ajouterContacts(pois: PoiSurTrace[], elements: Element[]): PoiSurTrace[] {
  const candidats = elements.map(versCandidat).filter((c) => c !== null);
  return pois.map((p) => {
    if (p.type !== 'refuge' || estBivouac(p) || vientDOsm(p)) return p;
    const osm = trouver(p, candidats);
    if (!osm && !p.fiche?.osm) return p;
    const { osm: _ancien, ...fiche } = p.fiche ?? { equipements: [], telephones: [] };
    return { ...p, fiche: { ...fiche, ...(osm ? { osm } : {}) } };
  });
}

/** Hébergements relus chez l'IGN ou refuges.info : le contact connu reste. */
export function reprendreContacts(pois: PoiSurTrace[], anciens: PoiSurTrace[]): PoiSurTrace[] {
  const connus = new Map(anciens.flatMap((p) => (p.fiche?.osm ? [[p.id, p.fiche.osm] as const] : [])));
  return pois.map((p) => (connus.has(idLieu(p.id)) ? { ...p, fiche: { equipements: [], telephones: [], ...p.fiche, osm: connus.get(idLieu(p.id))! } } : p));
}
