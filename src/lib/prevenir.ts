// Prévenir un proche avant de partir : itinéraire, retour prévu, et l'heure à partir de laquelle s'inquiéter.
import type { Randonnee, Reglages } from '../types';
import { formaterJour, instantA } from './dates';
import { etapesDe } from './etapes';
import { coordonnees } from './secours';
import { formaterDistance, formaterHeure, PART_PAUSES } from './temps';
import { fuseauDe } from './territoires';

/** Retard ordinaire, avant de s'inquiéter : une pause de plus, un détour, un téléphone sans réseau. */
export const MARGE_H = 3;
const DEMI_HEURE = 1_800_000;
/** Passé ce délai, le rappel ne sert plus : la rando est finie depuis longtemps. */
const OUBLI_MS = 48 * 3_600_000;

export interface Depart {
  debut: Date;
  retour: Date;
  /** À partir de quand s'inquiéter, à la demi-heure. */
  alerte: Date;
}

export function prevoirRetour(rando: Randonnee, reglages: Reglages): Depart {
  const etapes = etapesDe(rando, reglages);
  const fuseau = fuseauDe(rando.ligne[0]!);
  const heure = rando.heureDepart ?? '08:00';
  const debut = instantA(etapes[0]!.date, heure, fuseau);
  const fin = etapes.at(-1)!;
  const retour = new Date(instantA(fin.date, heure, fuseau).getTime() + fin.temps.heures * (1 + PART_PAUSES) * 3_600_000);
  return { debut, retour, alerte: new Date(Math.ceil((retour.getTime() + MARGE_H * 3_600_000) / DEMI_HEURE) * DEMI_HEURE) };
}

/** « mer. 30 déc. à 18:30 », à l'heure du téléphone. */
export const direInstant = (d: Date): string =>
  `${formaterJour(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)} à ${formaterHeure(d)}`;

/** Heure du téléphone et heure du parcours différentes : le proche doit savoir laquelle il lit. */
function precisionFuseau(rando: Randonnee, debut: Date): string {
  const fuseau = fuseauDe(rando.ligne[0]!);
  return fuseau && formaterHeure(debut) !== formaterHeure(debut, fuseau) ? `Heures de ${Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').at(-1)!.replace(/_/g, ' ')}.` : '';
}

export function messageDepart(rando: Randonnee, reglages: Reglages, alerte: Date, lien?: string | null): string {
  const { debut, retour } = prevoirRetour(rando, reglages);
  const etapes = etapesDe(rando, reglages);
  const depart = coordonnees(rando.ligne[0]!).replace(' ', '');
  const nuits = etapes.slice(0, -1).map((e) => {
    const tel = rando.pois.find((p) => p.id === e.id)?.fiche?.telephones[0];
    return `- ${formaterJour(e.date)} : ${e.nom}${tel ? ` (${tel})` : ''}`;
  });
  const metres = etapes.reduce((s, e) => s + e.temps.metres, 0);
  return [
    `Je pars en randonnée : ${rando.nom}${/\d ?k?m\)/.test(rando.nom) ? '' : ` (${formaterDistance(metres)})`}.`,
    `Départ : ${direInstant(debut)}, ici : https://maps.google.com/?q=${depart}`,
    ...(nuits.length ? ['Nuits prévues :', ...nuits] : []),
    `Retour prévu : ${direInstant(retour)}.`,
    `Sans nouvelles de moi le ${direInstant(alerte)}, appelle-moi, puis le 112 si je ne réponds pas : donne-leur ce message. Pas de réseau là-haut, donc pas d'inquiétude avant.`,
    precisionFuseau(rando, debut),
    lien ? `Mon parcours : ${lien}` : '',
  ].filter(Boolean).join('\n');
}

export const messageRetour = (rando: Pick<Randonnee, 'nom'>): string => `Tout va bien, ma randonnée est finie (${rando.nom}). Plus besoin de t'inquiéter !`;

export const messageRetard = (alerte: Date): string => `Tout va bien, mais j'ai du retard. Ne t'inquiète pas avant le ${direInstant(alerte)}.`;

/** Un proche attend encore des nouvelles ; `presse` : il va bientôt appeler les secours. */
export function rappel(prevenu: number | undefined, maintenant = Date.now()): { alerte: Date; presse: boolean } | null {
  if (prevenu === undefined || maintenant > prevenu + OUBLI_MS) return null;
  return { alerte: new Date(prevenu), presse: maintenant > prevenu - 2 * 3_600_000 };
}

/** Valeur d'un champ « date et heure », à l'heure du téléphone. */
export const pourChamp = (d: Date): string => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
