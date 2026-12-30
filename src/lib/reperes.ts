// Repères posés par l'utilisateur sur son parcours : bivouac, source à sec, danger… Gardés sur le téléphone, jamais partagés sans lui.
import type { Position, Randonnee, Repere, Trace, TypeRepere } from '../types';
import { projeter } from './geo';

export const TYPES_REPERE: Record<TypeRepere, { signe: string; nom: string }> = {
  bivouac: { signe: '⛺', nom: 'Bon bivouac' },
  eau: { signe: '💧', nom: 'Eau trouvée' },
  sec: { signe: '🚱', nom: 'Point d’eau à sec' },
  danger: { signe: '⚠️', nom: 'Danger' },
  beau: { signe: '⭐', nom: 'Bel endroit' },
  note: { signe: '📍', nom: 'Autre repère' },
};
export const MAX_REPERES = 200;
export const MAX_NOTE = 300;
/** Un point plus loin du parcours n'a rien à faire avec lui : voiture garée au mauvais endroit, autre région dans le même fichier. */
export const LOIN_M = 20_000;

export function creerRepere(ligne: Position[], position: Position, type: TypeRepere, note: string, le = Date.now(), rang = 0): Repere {
  const { d, ecart } = projeter(ligne, position);
  const texte = note.trim().slice(0, MAX_NOTE);
  return { id: `r${le.toString(36)}${rang ? `-${rang}` : ''}`, type, position, d, ecart, le, ...(texte ? { note: texte } : {}) };
}

/** Dans l'ordre de marche. */
export const ajouterRepere = (liste: Repere[] = [], r: Repere): Repere[] =>
  [...liste.filter((x) => x.id !== r.id), r].sort((a, b) => a.d - b.d).slice(0, MAX_REPERES);

export const nomRepere = (r: Repere): string => r.note ?? TYPES_REPERE[r.type].nom;

/** Points d'un fichier GPX, remis sur la portion choisie du parcours. */
export const reperesDuGpx = (ligne: Position[], points: NonNullable<Trace['points']>, le = Date.now()): Repere[] =>
  points
    .slice(0, MAX_REPERES)
    .map((p, i) => creerRepere(ligne, p.position, p.type, p.note, le, i))
    .filter((r) => r.ecart <= LOIN_M)
    .sort((a, b) => a.d - b.d);

/** Type et note tels qu'on les relit dans un GPX : le type y est écrit en toutes lettres. */
export const versGpx = (reperes: Repere[] = []): { position: Position; nom: string; type: string }[] =>
  reperes.map((r) => ({ position: r.position, nom: nomRepere(r), type: TYPES_REPERE[r.type].nom }));

export const typeDepuisNom = (nom: string | undefined): TypeRepere =>
  (Object.keys(TYPES_REPERE) as TypeRepere[]).find((t) => TYPES_REPERE[t].nom === nom) ?? 'note';

/** Le prochain, hors de ceux que l'on vient de dépasser. */
export const reperesDevant = ({ reperes }: Pick<Randonnee, 'reperes'>, d: number): Repere[] => (reperes ?? []).filter((r) => r.d > d + 50);
