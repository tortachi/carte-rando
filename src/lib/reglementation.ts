// Règles de bivouac et de chiens dans les cœurs de parc national et quelques réserves, relevées dans les textes officiels.
// Résumés à relire au moins une fois par an : une règle manquante est affichée comme telle, jamais devinée.
import type { Zone } from '../types';

export const REGLES_RELEVEES_LE = '2026-12-29';

export interface Regles {
  bivouac?: string;
  chiens?: string;
  /** La règle vue par qui dort sous la tente ; « une-heure » : permis à plus d'une heure de marche des routes et des limites. */
  tente?: 'permis' | 'interdit' | 'verifier' | 'une-heure';
  /** Page officielle à consulter. */
  lien: string;
}

const UNE_HEURE = 'permis de 19 h à 9 h, à plus d’une heure de marche des accès en voiture et des limites du cœur';
const CHIENS_INTERDITS = 'interdits, même en laisse';

const CONNUES: Record<string, Regles> = {
  FR3300001: { tente: 'interdit', bivouac: 'interdit, sauf près de certains refuges et sur réservation', chiens: CHIENS_INTERDITS, lien: 'https://www.vanoise-parcnational.fr/fr/parc-national-de-la-vanoise/la-reglementation-du-coeur' },
  FR3300003: { tente: 'une-heure', bivouac: UNE_HEURE, chiens: `${CHIENS_INTERDITS}, sauf sur quelques sentiers`, lien: 'https://www.pyrenees-parcnational.fr/fr/le-parc-national-des-pyrenees/la-reglementation-du-parc-national-des-pyrenees' },
  FR3300004: { tente: 'verifier', bivouac: 'permis de 19 h à 9 h, à moins de 50 m d’un GR ou d’un GRP, sauf portions interdites', chiens: 'en laisse', lien: 'https://www.cevennes-parcnational.fr/votre-visite/la-reglementation/les-regles-pour-toutes-et-tous-dans-le-coeur-du-parc-national-des' },
  FR3300005: { tente: 'une-heure', bivouac: `${UNE_HEURE}, une seule nuit par site, petite tente ; interdit à moins de 500 m des lacs du Lauvitel et de la Muzelle hors zones prévues, et là où un panneau l’indique ; réchaud à gaz seulement`, chiens: CHIENS_INTERDITS, lien: 'https://www.ecrins-parcnational.fr/reglementation' },
  FR3300006: { tente: 'une-heure', bivouac: `${UNE_HEURE} ; interdit dans la zone des gravures des Merveilles, hors aires prévues`, chiens: CHIENS_INTERDITS, lien: 'https://www.mercantour-parcnational.fr/fr/le-parc-national-du-mercantour/la-reglementation/foire-aux-questions' },
  FR3300009: { tente: 'permis', bivouac: 'permis, sauf forêt de Mare Longue, Grand Bassin, Rivière des Remparts, falaises du Piton des Neiges et du Grand Bénare ; tente montée avant le coucher du soleil et démontée dans la matinée', lien: 'https://reunion-parcnational.fr/fr/le-parc-national-de-la-reunion/reglementation/bivouac-en-coeur-de-parc-national' },
  FR3300010: { tente: 'interdit', bivouac: 'interdit', chiens: 'en laisse', lien: 'https://www.calanques-parcnational.fr/en/regulations-land' },
  FR3300011: { lien: 'https://forets-parcnational.fr/votre-visite/la-reglementation/la-reglementation-du-coeur' },
  // Réserves naturelles : arrêté inter-préfectoral pris pour le décret 85-280, articles 14, 15 et 19 ; arrêté du préfet de l'Ain du 16 octobre 2017.
  FR3600074: { tente: 'permis', bivouac: 'permis une nuit, de 17 h à 9 h, avec une installation légère ; feux interdits', lien: 'https://www.parc-du-vercors.fr/sites/default/files/actualites/Accueil%20Biodiversit%C3%A9/ArreteApplicationDecretRNHPVComplet.pdf' },
  FR3600001: { tente: 'interdit', bivouac: 'interdit', lien: 'https://www.chamrousse.com/medias/images/info_pages/manuel-du-bivouac-en-belledonne-3291.pdf' },
  FR3600112: { tente: 'interdit', bivouac: 'tente, bâche et tout autre abri interdits ; à la belle étoile, permis une nuit de 19 h à 9 h, à moins de 20 m d’un sentier balisé, hors alpages occupés et zones de quiétude', chiens: CHIENS_INTERDITS, lien: 'https://binnette.github.io/GAC/Bivouac/assets/2017_Jura_AP-bivouac-signe.pdf' },
};

export const TYPES_ZONE: Record<Zone['type'], string> = {
  parc: 'Cœur de parc national',
  integrale: 'Réserve intégrale',
  reserve: 'Réserve naturelle',
  biologique: 'Réserve biologique',
  faune: 'Réserve de chasse et de faune sauvage',
  biotope: 'Biotope protégé',
};

export const reglesDe = (z: Zone): Regles => CONNUES[z.id] ?? { lien: `https://inpn.mnhn.fr/espace/protege/${z.id}` };

export const titreZone = (z: Zone): string => (z.nom.toLowerCase().startsWith('réserve') || z.nom.toLowerCase().startsWith('périmètre') ? z.nom : `${TYPES_ZONE[z.type]} · ${z.nom}`);

/** Les règles en phrases, dans l'ordre où on les lit. */
export function direRegles(z: Zone): string[] {
  const r = reglesDe(z);
  if (z.type === 'integrale') return ['Accès réglementé, parfois interdit : renseignez-vous avant de passer.'];
  const connues = [r.bivouac && `Bivouac : ${r.bivouac}.`, r.chiens && `Chiens : ${r.chiens}.`].filter((x): x is string => !!x);
  if (connues.length === 2) return connues;
  return [...connues, z.type === 'biotope' ? 'Certaines activités y sont interdites par arrêté : voir la fiche.' : `${connues.length ? 'Autres règles' : 'Bivouac, chiens'} : règles propres à cet espace, à vérifier sur la page officielle.`];
}
