// Alertes du jour de Météo-France : vigilance par département, risque d'avalanche par massif. Rassemblées toutes les heures par scripts/bulletins.ts.
import { ajouterJours, aujourdHui, formaterInstant, formaterJour, instantA } from './dates';
import { chaine, date, essayer, invalide, liste, nombre, objet, option } from './partage';
import type { Position } from '../types';
import { echantillonner } from './geo';
import { degresLat, degresLon } from './sources/bdtopo';
import { dedans } from './sources/zones';

export const URL_BULLETINS = 'https://raw.githubusercontent.com/tortachi/carte-rando/bulletins/bulletins.json';
export const SITE_VIGILANCE = 'https://vigilance.meteofrance.fr/';

export interface Alerte {
  phenomene: string;
  /** 2 jaune, 3 orange, 4 rouge. */
  couleur: number;
  heures: { de: number; a: number; couleur: number }[];
}
export interface Avalanche {
  nom: string;
  emis: number;
  fin: number;
  risque: number;
  bas: number;
  haut?: number;
  altitude?: number;
  resume: string;
  suite?: { jour: string; risque: number };
}
export interface Bulletins {
  vigilance?: { emis: number; periodes: { de: number; a: number; departements: Map<string, Alerte[]> }[] };
  avalanche: Map<string, Avalanche>;
}

export const COULEURS: Record<number, { signe: string; nom: string }> = { 2: { signe: '🟡', nom: 'jaune' }, 3: { signe: '🟠', nom: 'orange' }, 4: { signe: '🔴', nom: 'rouge' } };
export const PHENOMENES: Record<string, string> = { 1: 'vent violent', 2: 'pluie et inondation', 3: 'orages', 4: 'crues', 5: 'neige et verglas', 6: 'canicule', 7: 'grand froid', 8: 'avalanches', 9: 'vagues et submersion' };
export const RISQUES: Record<number, string> = { 1: 'faible', 2: 'limité', 3: 'marqué', 4: 'fort', 5: 'très fort' };

const instant = (v: unknown): number => {
  const t = Date.parse(chaine(v));
  return Number.isNaN(t) ? invalide() : t;
};
const entre = (min: number, max: number) => (v: unknown): number => {
  const n = nombre(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : invalide();
};
const degre = entre(1, 5);

/** Un fichier abîmé est refusé en entier : un département oublié passerait pour calme. */
export function lireBulletins(v: unknown): Bulletins {
  const o = objet(v);
  if (o.format !== 'bulletins' || o.version !== 1) invalide();
  const vigilance = o.vigilance === undefined ? undefined : objet(o.vigilance);
  return {
    ...(vigilance ? { vigilance: {
      emis: instant(vigilance.emis),
      periodes: liste(vigilance.periodes, 4).map((x) => {
        const p = objet(x);
        return {
          de: instant(p.de), a: instant(p.a),
          departements: new Map(Object.entries(objet(p.departements)).map(([d, l]) => [d, liste(l, 30).map((y) => {
            const [phenomene, couleur, heures] = liste(y, 3);
            return { phenomene: chaine(phenomene), couleur: entre(2, 4)(couleur), heures: liste(heures, 100).map((h) => { const [de, a, c] = liste(h, 3); return { de: instant(de), a: instant(a), couleur: entre(2, 4)(c) }; }) };
          })])),
        };
      }),
    } } : {}),
    avalanche: new Map(Object.entries(objet(o.avalanche ?? {})).flatMap(([id, x]): [string, Avalanche][] => {
      const lu = essayer((): Avalanche => {
        const b = objet(x);
        return {
          nom: chaine(b.nom), emis: instant(b.emis), fin: instant(b.fin), risque: degre(b.risque), bas: degre(b.bas), resume: chaine(b.resume),
          ...option('haut', b.haut, degre), ...option('altitude', b.altitude, nombre),
          ...option('suite', b.suite, (s) => ({ jour: date(objet(s).jour), risque: degre(objet(s).risque) })),
        };
      });
      return lu ? [[id, lu]] : [];
    })),
  };
}

interface Contour { id: string; nom: string; chaine?: string; formes: Position[][][] }
export interface Territoires { departements: Contour[]; massifs: Contour[] }
/** Les contours sont simplifiés à un kilomètre près : on garde aussi ce qui est tout proche. */
const MARGE_M = 1500;

export function traverses(ligne: Position[], contours: Contour[]): Contour[] {
  const dy = degresLat(MARGE_M);
  const points = echantillonner(ligne, 1000).flatMap(([x, y]): Position[] => {
    const dx = degresLon(MARGE_M, y);
    return [[x, y], [x + dx, y], [x - dx, y], [x, y + dy], [x, y - dy]];
  });
  return contours.filter((c) => c.formes.some((f) => {
    const [xs, ys] = [f[0]!.map((p) => p[0]), f[0]!.map((p) => p[1])];
    const [o, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    return points.some((p) => p[0] >= o && p[0] <= e && p[1] >= s && p[1] <= n && dedans(p, f));
  }));
}

export async function territoiresDe(ligne: Position[]): Promise<Territoires> {
  const { departements, avalanche } = (await import('../donnees/contours.json')).default as unknown as { departements: Contour[]; avalanche: Contour[] };
  return { departements: traverses(ligne, departements), massifs: traverses(ligne, avalanche) };
}

export interface Vigie { departement: string; nom: string; alertes: Alerte[] }
/**
 * Alertes des départements entre deux instants. null : la carte ne couvre pas ce moment, ou n'est plus valable ; ce n'est pas « rien à signaler ».
 */
export function vigilanceEntre(b: Bulletins | null, departements: Contour[], de: number, a: number): Vigie[] | null {
  const periodes = (b?.vigilance?.periodes ?? []).filter((p) => p.a > de && p.de < a);
  if (!periodes.length || !departements.length) return null;
  return departements.flatMap(({ id, nom }) => {
    const pires = new Map<string, Alerte>();
    for (const p of periodes) for (const x of p.departements.get(id) ?? []) {
      // Les crues n'ont pas d'heures : elles valent pour toute la période.
      const heures = x.heures.filter((h) => h.a > de && h.de < a);
      if (x.heures.length && !heures.length) continue;
      const couleur = heures.length ? Math.max(...heures.map((h) => h.couleur)) : x.couleur;
      const avant = pires.get(x.phenomene);
      pires.set(x.phenomene, { phenomene: x.phenomene, couleur: Math.max(couleur, avant?.couleur ?? 0), heures: [...(avant?.heures ?? []), ...heures] });
    }
    const alertes = [...pires.values()].sort((x, y) => y.couleur - x.couleur);
    return alertes.length ? [{ departement: id, nom, alertes }] : [];
  });
}

/** Le bulletin du jour ou, à défaut, ce qu'un bulletin plus ancien annonçait pour aujourd'hui. Un bulletin périmé ne dit rien d'autre. */
export type Risque = { nom: string; risque: number; emis: number } & ({ bulletin: Avalanche } | { bulletin?: undefined });
export function risqueDuJour(b: Bulletins | null, massif: string, maintenant: number): Risque | undefined {
  const lu = b?.avalanche.get(massif);
  if (!lu) return undefined;
  if (lu.fin > maintenant) return { nom: lu.nom, risque: lu.risque, emis: lu.emis, bulletin: lu };
  return lu.suite?.jour === aujourdHui(new Date(maintenant)) ? { nom: lu.nom, risque: lu.suite.risque, emis: lu.emis } : undefined;
}
export function direRisque({ bulletin: b, risque, emis }: Risque): string {
  if (!b) return `${risque} sur 5 (${RISQUES[risque]!}) : simple tendance annoncée le ${formaterInstant(emis)}, à confirmer par le bulletin du jour`;
  return b.haut !== undefined && b.haut !== b.bas && b.altitude
    ? `${b.haut} sur 5 (${RISQUES[b.haut]!}) au-dessus de ${b.altitude} m, ${b.bas} (${RISQUES[b.bas]!}) plus bas`
    : `${b.risque} sur 5 (${RISQUES[b.risque]!})`;
}

const PAGES: Record<string, string> = { 'Alpes du Nord': 'alpes-du-nord', 'Alpes du Sud': 'alpes-du-sud', Pyrénées: 'pyrenees', Corse: 'corse' };
export const siteAvalanche = (chaineDeMontagnes = ''): string => `https://meteofrance.com/meteo-montagne/${PAGES[chaineDeMontagnes] ?? 'alpes-du-nord'}/risques-avalanche`;

/** Les bulletins paraissent de novembre à mai. */
export const saisonNeige = (jour: string): boolean => !/-(06|07|08|09|10)-/.test(jour);
/** Mois où les préfectures du Sud ferment des massifs au jour le jour. */
export const saisonFeux = (jour: string): boolean => /-(06|07|08|09)-/.test(jour);
/** Départements où l'accès aux massifs peut être fermé l'été ; adresse de la préfecture, qui publie la carte du jour. */
const FEUX: Record<string, string> = {
  '04': 'alpes-de-haute-provence', '05': 'hautes-alpes', '06': 'alpes-maritimes', '07': 'ardeche', '11': 'aude', '13': 'bouches-du-rhone', '2A': 'corse-du-sud', '2B': 'haute-corse',
  26: 'drome', 30: 'gard', 33: 'gironde', 34: 'herault', 40: 'landes', 48: 'lozere', 66: 'pyrenees-orientales', 83: 'var', 84: 'vaucluse',
};
export const prefecturesFeux = (departements: Contour[]): { nom: string; url: string }[] =>
  departements.flatMap(({ id, nom }) => (FEUX[id] ? [{ nom, url: `https://www.${FEUX[id]}.gouv.fr/` }] : []));

export const direAlertes = (v: Vigie): string => `${v.nom} : ${v.alertes.map((x) => `${COULEURS[x.couleur]!.signe} ${PHENOMENES[x.phenomene] ?? 'phénomène dangereux'} (${COULEURS[x.couleur]!.nom})`).join(', ')}`;
export const direSuite = (b: Avalanche): string => (b.suite ? `Tendance pour le ${formaterJour(b.suite.jour)} : ${b.suite.risque} sur 5.` : '');

/** Moment couvert par les alertes : ce qui reste de la rando, ou les deux jours qui viennent si elle n'a pas de date. null : elle est finie. */
export function fenetre(depart: string | undefined, dernier: string, maintenant: number): { de: number; a: number } | null {
  if (!depart) return { de: maintenant, a: maintenant + 2 * 86_400_000 };
  const a = instantA(ajouterJours(dernier, 1), '00:00').getTime();
  return a <= maintenant ? null : { de: Math.max(maintenant, instantA(depart, '00:00').getTime()), a };
}
/** La vigilance porte sur aujourd'hui et demain : plus tard, il n'y a rien à lire. */
export const tropTot = (de: number, maintenant: number): boolean => de >= instantA(ajouterJours(aujourdHui(new Date(maintenant)), 2), '00:00').getTime();
/** Deux cartes par jour, à 6 h et 16 h : au-delà, au moins une a été manquée. */
export const vigilanceVieille = (b: Bulletins | null, maintenant: number): boolean => maintenant - (b?.vigilance?.emis ?? 0) > 16 * 3_600_000;
