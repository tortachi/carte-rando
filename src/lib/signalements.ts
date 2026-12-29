// Erreurs relevées sur place dans les commerces d'OpenStreetMap : gardées sur le téléphone, puis envoyées par l'utilisateur lui-même.
import type { Commerce, Motif, Signalement } from '../types';
import { formaterJour } from './dates';

export const MOTIFS: Record<Motif, string> = {
  ferme: 'Fermé définitivement',
  horaires: 'Horaires faux',
  absent: 'N’existe pas ici',
  autre: 'Autre chose',
};

export const signaler = (c: Commerce, motif: Motif, texte: string, le: string): Signalement => ({
  commerce: c.id, nom: c.nom, nature: c.nature, position: c.position, motif, le, ...(texte.trim() ? { texte: texte.trim().slice(0, 500) } : {}),
});

/** Le dernier avis compte seul : on peut changer d'idée avant d'envoyer. */
export const ajouter = (liste: Signalement[] = [], s: Signalement): Signalement[] => [...liste.filter((x) => x.commerce !== s.commerce), s];

/** On n'envoie plus personne vers un commerce que l'on a vu fermé. */
export const encoreLa = (commerces: Commerce[] = [], signalements: Signalement[] = []): Commerce[] => {
  const perdus = new Set(signalements.filter((s) => s.motif === 'ferme' || s.motif === 'absent').map((s) => s.commerce));
  return perdus.size ? commerces.filter((c) => !perdus.has(c.id)) : commerces;
};

/** « osm-node-123 » → sa page sur OpenStreetMap. */
export function pageOsm(id: string): string | undefined {
  const m = /^osm-(node|way|relation)-(\d+)$/.exec(id);
  return m ? `https://www.openstreetmap.org/${m[1]}/${m[2]}` : undefined;
}

/** Texte public : ce qui a été vu, où et quand, rien sur l'auteur ni sur sa rando. */
export const texteNote = (s: Signalement): string =>
  [`${s.nom} (${s.nature}) : ${MOTIFS[s.motif].toLowerCase()}.`, s.texte, `Constaté sur place le ${formaterJour(s.le)} ${s.le.slice(0, 4)}.`, pageOsm(s.commerce)].filter(Boolean).join('\n');

/** Page d'OpenStreetMap où écrire un signalement à cet endroit. */
export const pageNote = ({ position: [lon, lat] }: Signalement): string =>
  `https://www.openstreetmap.org/note/new#map=19/${lat.toFixed(6)}/${lon.toFixed(6)}`;
