// Proposition des nuits selon la durée de marche visée par jour.
import type { PointProfil, PoiSurTrace, Parties, Randonnee, Reglages } from '../types';
import { ajouterJours, aujourdHui, instantA } from './dates';
import { longueur, positionA } from './geo';
import { meteoEtape, type Prevision } from './meteo';
import { avecDetour, departLimite, tempsRestant, type Restant } from './temps';
import { fuseauDe } from './territoires';

export interface Etape {
  id: string;
  nom: string;
  date: string;
  de: number;
  a: number;
  /** Détours jusqu'aux hébergements compris. */
  temps: Restant;
  /** Mètres hors du tracé, du refuge de la veille puis jusqu'à celui du soir. */
  detour: number;
  /** Journée sur place : on dort au même refuge que la veille. */
  repos: boolean;
  prevision: Prevision | null;
}

export const MAX_NUITS_SUR_PLACE = 5;

/** Nuits prévues dans l'ordre du parcours, un refuge autant de fois qu'on y dort. */
export const nuitsPrevues = (rando: Parties<'pois' | 'nuits'>, total: number): PoiSurTrace[] =>
  candidats(rando.pois, total).flatMap((p) => Array<PoiSurTrace>(Math.min(MAX_NUITS_SUR_PLACE, rando.nuits.filter((n) => n === p.id).length)).fill(p));

/** Les journées de marche, découpées aux nuits choisies. */
export function etapesDe(rando: Parties<'ligne' | 'profil' | 'pois' | 'nuits' | 'depart' | 'meteo'>, reglages: Reglages): Etape[] {
  const total = longueur(rando.ligne);
  const nuits = nuitsPrevues(rando, total);
  const depart = rando.depart ?? aujourdHui();
  let de = 0;
  let quitte = 0;
  return [...nuits, { id: 'arrivee', nom: 'Arrivée', d: total, ecart: 0 }].map((fin, i, toutes) => {
    const date = ajouterJours(depart, i);
    const repos = i > 0 && toutes[i - 1]!.id === fin.id;
    const detour = repos ? 0 : quitte + fin.ecart;
    const etape = {
      id: fin.id, nom: fin.nom, date, de, a: fin.d,
      temps: avecDetour(tempsRestant(rando.profil, de, fin.d, reglages), detour, reglages), detour,
      repos,
      prevision: meteoEtape(rando.meteo, date, de, fin.d),
    };
    de = fin.d;
    quitte = fin.ecart;
    return etape;
  });
}

/** « court » : aucun départ de jour ne suffit ; « tard » : l'heure de départ choisie ne laisse pas le temps, pauses comprises. */
export function arriveeDeNuit(rando: Pick<Randonnee, 'ligne' | 'heureDepart'>, e: Pick<Etape, 'a' | 'date' | 'temps' | 'repos'>): 'court' | 'tard' | null {
  const l = e.repos ? null : departLimite(positionA(rando.ligne, e.a), e.date, e.temps.heures);
  if (!l) return null;
  return l.deNuit ? 'court' : instantA(e.date, rando.heureDepart ?? '08:00', fuseauDe(rando.ligne[0]!)) > l.limite ? 'tard' : null;
}

/** Refuge gardé ou gîte : repas, couchage, et quelqu'un sur place. */
export const estGarde = (p: Pick<PoiSurTrace, 'type' | 'detail'>): boolean => p.type === 'refuge' && /^(refuge gardé|gîte|auberge|hôtel)/i.test(p.detail);

/** Un emplacement pour une tente : ni un abri de secours, ni une nuit à proposer d'office. */
export const estCamping = (p: Pick<PoiSurTrace, 'type' | 'detail'>): boolean => p.type === 'refuge' && /^(camping|bivouac)/.test(p.detail);

/** Endroit choisi au bord du parcours, sans rien ni personne sur place. */
export const PREFIXE_BIVOUAC = 'biv-';
export const estBivouac = (p: Pick<PoiSurTrace, 'id'>): boolean => p.id.startsWith(PREFIXE_BIVOUAC);

/** Coût d'un découpage, comparé terme à terme : heures en trop, nombre de jours, nuits moins bien placées, inégalité des journées. */
type Cout = [number, number, number, number];

const meilleur = (a: Cout, b: Cout): boolean => {
  for (let i = 0; i < 4; i++) if (Math.abs(a[i]! - b[i]!) > 1e-9) return a[i]! < b[i]!;
  return false;
};

/** Refuges utilisables comme fin d'étape : ni au départ, ni à l'arrivée. */
export const candidats = (pois: PoiSurTrace[], total: number): PoiSurTrace[] =>
  pois.filter((p) => p.type === 'refuge' && p.d > 100 && p.d < total - 100).sort((a, b) => a.d - b.d);

/**
 * Choisit les nuits : le moins de dépassement possible, puis le moins de jours,
 * puis les nuits préférées (refuges gardés, sauf avis contraire), puis les journées les plus égales. `depasse` signale qu'une journée reste trop longue.
 */
export function proposerNuits(
  profil: PointProfil[],
  pois: PoiSurTrace[],
  total: number,
  reglages: Reglages,
  /** Sous la tente : tous les `pois` comptent, du mieux (0) au moins bien placé. */
  preference?: (p: PoiSurTrace) => number,
  /** Écart au tracé de l'endroit d'où l'on part. */
  ecartDepart = 0,
): { nuits: string[]; depasse: boolean } {
  const refuges = candidats(pois, total).filter((p) => preference || !estCamping(p));
  const malus = refuges.map(preference ?? ((p) => (estGarde(p) ? 0 : 1)));
  const bornes = [0, ...refuges.map((r) => r.d), total];
  const ecarts = [ecartDepart, ...refuges.map((r) => r.ecart), 0];
  const couts: Cout[] = [[0, 0, 0, 0]];
  const depuis: number[] = [0];
  for (let j = 1; j < bornes.length; j++) {
    for (let i = j - 1; i >= 0; i--) {
      const trajet = avecDetour(tempsRestant(profil, bornes[i]!, bornes[j]!, reglages), ecarts[j], reglages);
      const h = avecDetour(trajet, ecarts[i], reglages).heures;
      // En reculant, la journée ne fait que s'allonger (hors détour du matin) : elle dépasse déjà plus que le meilleur découpage trouvé.
      if (couts[j] && trajet.heures - reglages.heuresParJour > couts[j]![0] + 1e-9) break;
      const c: Cout = [
        couts[i]![0] + Math.max(0, h - reglages.heuresParJour),
        couts[i]![1] + 1,
        couts[i]![2] + (malus[j - 1] ?? 0),
        couts[i]![3] + h * h,
      ];
      if (!couts[j] || meilleur(c, couts[j]!)) {
        couts[j] = c;
        depuis[j] = i;
      }
    }
  }
  const nuits: string[] = [];
  for (let j = depuis[bornes.length - 1]!; j > 0; j = depuis[j]!) nuits.unshift(refuges[j - 1]!.id);
  return { nuits, depasse: couts.at(-1)![0] > 1e-9 };
}
