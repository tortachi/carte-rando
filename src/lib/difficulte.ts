// Difficulté du sentier et passages délicats : ce qu'OpenStreetMap en dit, et surtout ce qu'il n'en dit pas.
import type { Delicat, Difficulte } from '../types';

/** Échelle du Club alpin suisse (SAC), reprise par OpenStreetMap : T1 à T6. */
export const NIVEAUX: Record<number, { nom: string; detail: string }> = {
  1: { nom: 'chemin facile', detail: 'large ou bien tracé, sans danger de chute' },
  2: { nom: 'sentier de montagne', detail: 'parfois raide, pied sûr conseillé' },
  3: { nom: 'sentier exigeant', detail: 'passages exposés possibles, mains parfois utiles pour l’équilibre' },
  4: { nom: 'sentier alpin', detail: 'exposé, il faut parfois poser les mains ; expérience de la montagne nécessaire' },
  5: { nom: 'sentier alpin exigeant', detail: 'très exposé, passages d’escalade facile ; pour randonneurs alpins confirmés' },
  6: { nom: 'sentier alpin difficile', detail: 'escalade et terrain très exposé, souvent sans marques ; pour alpinistes' },
};
export const TYPES_DELICAT: Record<Delicat['type'], { signe: string; nom: string }> = {
  sentier: { signe: '🥾', nom: 'Sentier difficile' },
  via: { signe: '⛓️', nom: 'Via ferrata' },
  cable: { signe: '⛓️', nom: 'Câble ou chaîne' },
  echelle: { signe: '🪜', nom: 'Échelle ou barreaux' },
  gue: { signe: '🌊', nom: 'Passage à gué' },
  ferme: { signe: '🚧', nom: 'Interdit à pied ou en travaux' },
  flou: { signe: '🌫️', nom: 'Sentier peu visible' },
};

export const nomDelicat = (p: Pick<Delicat, 'type' | 'niveau'>): string =>
  p.type === 'sentier' && p.niveau ? `T${p.niveau}, ${NIVEAUX[p.niveau]!.nom}` : TYPES_DELICAT[p.type].nom;

/** À dire avant de partir et avant d'y arriver ; un T3 ou un sentier peu visible se lit dans la liste. */
export const serieux = (p: Pick<Delicat, 'type' | 'niveau'>): boolean => p.type !== 'flou' && (p.type !== 'sentier' || (p.niveau ?? 0) >= 4);

export const niveauMax = (d: Difficulte): number => d.metres.reduce((max, m, i) => (m > 0 ? i + 1 : max), 0);
/** Part du parcours dont la difficulté est écrite dans OpenStreetMap, de 0 à 1. */
export const partConnue = (d: Difficulte, total: number): number => Math.min(1, d.metres.reduce((s, m) => s + m, 0) / Math.max(1, total));

/** Le silence d'OpenStreetMap ne veut pas dire « facile » : il est toujours rappelé. */
export function direConnu(d: Difficulte, total: number): string {
  const part = partConnue(d, total);
  if (part === 0) return 'Difficulté non renseignée dans OpenStreetMap.';
  return part > 0.97 ? 'Difficulté renseignée sur tout le parcours.' : `Difficulté non renseignée sur ${Math.max(3, Math.round((1 - part) * 100))} % du parcours, routes et pistes comprises.`;
}

/** Les prochains, celui où l'on se trouve compris. */
export const delicatsDevant = (d: Difficulte | undefined, ici: number, portee = Infinity): Delicat[] =>
  (d?.passages ?? []).filter((p) => p.a > ici - 20 && p.de < ici + portee);
