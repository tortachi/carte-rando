// Règles de bivouac et de chiens dans les cœurs de parc national, relevées sur les sites officiels des parcs.
// Résumés à relire au moins une fois par an : une règle manquante est affichée comme telle, jamais devinée.
import type { Zone } from '../types';

export const REGLES_RELEVEES_LE = '2026-12-29';

export interface Regles {
  bivouac?: string;
  chiens?: string;
  /** Page officielle à consulter. */
  lien: string;
}

const UNE_HEURE = 'permis de 19 h à 9 h, à plus d’une heure de marche des accès en voiture et des limites du cœur';
const CHIENS_INTERDITS = 'interdits, même en laisse';

const PARCS: Record<string, Regles> = {
  FR3300001: { bivouac: 'interdit, sauf près de certains refuges et sur réservation', chiens: CHIENS_INTERDITS, lien: 'https://www.vanoise-parcnational.fr/fr/parc-national-de-la-vanoise/la-reglementation-du-coeur' },
  FR3300003: { bivouac: UNE_HEURE, chiens: `${CHIENS_INTERDITS}, sauf sur quelques sentiers`, lien: 'https://www.pyrenees-parcnational.fr/fr/le-parc-national-des-pyrenees/la-reglementation-du-parc-national-des-pyrenees' },
  FR3300004: { bivouac: 'permis de 19 h à 9 h, à moins de 50 m d’un GR ou d’un GRP, sauf portions interdites', chiens: 'en laisse', lien: 'https://www.cevennes-parcnational.fr/votre-visite/la-reglementation/les-regles-pour-toutes-et-tous-dans-le-coeur-du-parc-national-des' },
  FR3300005: { bivouac: `${UNE_HEURE} ; encadré au Lauvitel et à la Muzelle`, chiens: CHIENS_INTERDITS, lien: 'https://www.ecrins-parcnational.fr/reglementation' },
  FR3300006: { bivouac: `${UNE_HEURE} ; interdit dans la zone des gravures des Merveilles, hors aires prévues`, chiens: CHIENS_INTERDITS, lien: 'https://www.mercantour-parcnational.fr/fr/le-parc-national-du-mercantour/la-reglementation/foire-aux-questions' },
  FR3300009: { bivouac: 'permis, sauf dans certains secteurs', lien: 'https://reunion-parcnational.fr/fr/le-parc-national-de-la-reunion/reglementation/bivouac-en-coeur-de-parc-national' },
  FR3300010: { bivouac: 'interdit', chiens: 'en laisse', lien: 'https://www.calanques-parcnational.fr/en/regulations-land' },
  FR3300011: { lien: 'https://forets-parcnational.fr/votre-visite/la-reglementation/la-reglementation-du-coeur' },
};

export const TYPES_ZONE: Record<Zone['type'], string> = {
  parc: 'Cœur de parc national',
  integrale: 'Réserve intégrale',
  reserve: 'Réserve naturelle',
  biologique: 'Réserve biologique',
  faune: 'Réserve de chasse et de faune sauvage',
  biotope: 'Biotope protégé',
};

export const reglesDe = (z: Zone): Regles => PARCS[z.id] ?? { lien: `https://inpn.mnhn.fr/espace/protege/${z.id}` };

export const titreZone = (z: Zone): string => (z.nom.toLowerCase().startsWith('réserve') || z.nom.toLowerCase().startsWith('périmètre') ? z.nom : `${TYPES_ZONE[z.type]} · ${z.nom}`);

/** Les règles en phrases, dans l'ordre où on les lit. */
export function direRegles(z: Zone): string[] {
  const r = reglesDe(z);
  if (z.type === 'integrale') return ['Accès réglementé, parfois interdit : renseignez-vous avant de passer.'];
  const connues = [r.bivouac && `Bivouac : ${r.bivouac}.`, r.chiens && `Chiens : ${r.chiens}.`].filter((x): x is string => !!x);
  if (connues.length === 2) return connues;
  return [...connues, z.type === 'biotope' ? 'Certaines activités y sont interdites par arrêté : voir la fiche.' : `${connues.length ? 'Autres règles' : 'Bivouac, chiens'} : règles propres à cet espace, à vérifier sur la page officielle.`];
}
