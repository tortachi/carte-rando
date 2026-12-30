// En cas de pépin, sans réseau de données : où se replier et quoi transmettre aux secours.
import { estCamping } from './etapes';
import type { PointProfil, PoiSurTrace, Position, Randonnee, Reglages } from '../types';
import { formaterInstant } from './dates';
import type { PointJournal } from './db';
import { positionA, projeter } from './geo';
import type { Releve } from './gps';
import { altitudeA, avecDetour, freinageSur, tempsRestant, type Restant } from './temps';

type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh'>;

/** Temps pour revenir sur ses pas de `de` à `a` : ce qu'on avait descendu se remonte. */
export function tempsRetour(profil: PointProfil[], de: number, a: number, allure: Allure): Restant {
  const t = tempsRestant(profil, a, de, allure);
  return { ...t, plus: t.moins, moins: t.plus, heures: t.metres / 1000 / allure.vitesseKmh + t.moins / allure.monteeMh + (t.reliefConnu ? freinageSur(profil, a, de, allure, true) : 0) };
}

export interface Repli extends Restant {
  nom: string;
  sens: 'avant' | 'arriere';
  poi?: PoiSurTrace;
}

/** L'abri le plus proche devant et derrière (à défaut l'arrivée et le départ), le plus rapide d'abord. */
export function replis(pois: PoiSurTrace[], profil: PointProfil[], d: number, total: number, allure: Allure): Repli[] {
  const abris = pois.filter((p) => p.type === 'refuge' && !estCamping(p));
  const devant = abris.find((p) => p.d >= d);
  const derriere = abris.findLast((p) => p.d < d);
  const choix: Repli[] = [
    { nom: devant?.nom ?? 'Arrivée', sens: 'avant', ...(devant ? { poi: devant } : {}), ...avecDetour(tempsRestant(profil, d, devant?.d ?? total, allure), devant?.ecart, allure) },
    { nom: derriere?.nom ?? 'Départ', sens: 'arriere', ...(derriere ? { poi: derriere } : {}), ...avecDetour(tempsRetour(profil, d, derriere?.d ?? 0, allure), derriere?.ecart, allure) },
  ];
  return choix.sort((a, b) => a.heures - b.heures);
}

/** Degrés décimaux : le format le plus simple à dicter et à coller dans une carte. */
export const coordonnees = ([lon, lat]: Position): string => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

/** D'où vient la position : ne jamais donner aux secours une supposition pour une mesure. */
export type Origine =
  | 'gps' // reçue à l'instant
  | 'ancienne' // GPS, mais plus rien depuis
  | 'indiquee' // touchée sur la carte
  | 'avancement' // déduite d'un avancement enregistré, sans date
  | 'inconnue'; // seul le départ du parcours est connu

export interface Localisation {
  position: Position;
  origine: Origine;
  /** Rayon d'incertitude, pour une position GPS ; heure où elle a été reçue, ou touchée sur la carte. */
  precision?: number;
  date?: number;
  altitude: number | null;
  /** Où l'on est le long du tracé, et à quelle distance de lui ; absent si on n'en sait rien. */
  d?: number;
  ecart: number;
}

/** Endroit touché sur la carte, tel quel : il peut être loin du tracé. */
export interface Touche {
  position: Position;
  date: number;
}

export const ANCIENNE_MS = 5 * 60_000;
/** Au-delà, la dernière position enregistrée date d'une autre marche. */
const OUBLIEE_MS = 48 * 3_600_000;
const PRES_DU_TRACE_M = 100;

export function localiser(
  { ligne, profil }: Pick<Randonnee, 'ligne' | 'profil'>,
  suivi: { releve: Releve | null; d: number; touche?: Touche | null | undefined },
  dernier: PointJournal | undefined,
  maintenant = Date.now(),
): Localisation {
  const mesuree = (position: Position, precision: number, date: number, dConnu?: number): Localisation => {
    const { ecart, d: proche } = projeter(ligne, position);
    // L'avancement distingue l'aller du retour ; loin du tracé, il date d'avant : seul le point le plus proche compte.
    const d = dConnu !== undefined && ecart < PRES_DU_TRACE_M ? dConnu : proche;
    return {
      position, precision, date, ecart, d,
      origine: maintenant - date > ANCIENNE_MS ? 'ancienne' : 'gps',
      altitude: ecart < PRES_DU_TRACE_M ? altitudeA(profil, d) : null,
    };
  };
  if (suivi.releve) return mesuree(suivi.releve.position, suivi.releve.precision, suivi.releve.recu, suivi.d);
  // Un toucher, peut-être accidentel, ne remplace pas une position mesurée après lui ou à l'instant.
  const mesureDAbord = dernier && (maintenant - dernier.date <= ANCIENNE_MS || dernier.date > (suivi.touche?.date ?? Infinity));
  if (suivi.touche && !mesureDAbord) {
    const { position, date } = suivi.touche;
    const { ecart, d: proche } = projeter(ligne, position);
    const pres = ecart < PRES_DU_TRACE_M;
    const d = pres ? suivi.d : proche;
    return { position, date, ecart, d, origine: 'indiquee', altitude: pres ? altitudeA(profil, d) : null };
  }
  const surTrace = (origine: Origine): Localisation => ({ position: positionA(ligne, suivi.d), origine, altitude: altitudeA(profil, suivi.d), d: suivi.d, ecart: 0 });
  if (dernier && maintenant - dernier.date < OUBLIEE_MS) return mesuree(dernier.position, dernier.precision, dernier.date, dernier.d);
  if (suivi.d > 0) return surTrace('avancement');
  return { position: ligne[0]!, origine: 'inconnue', altitude: null, ecart: 0 };
}

export function messageSecours(l: Localisation, rando: string, lien = false): string {
  const ou = coordonnees(l.position);
  const mesure = `à ${Math.round(l.precision ?? 0)} m près, le ${formaterInstant(l.date ?? 0)}`;
  const phrase: Record<Origine, string> = {
    gps: `Position GPS ${mesure} : ${ou}`,
    ancienne: `Dernière position GPS connue, ${mesure} : ${ou}`,
    indiquee: `Position indiquée à la main sur la carte, sans GPS, le ${formaterInstant(l.date ?? 0)} : ${ou}`,
    avancement: `Position incertaine, sans GPS, d'après mon avancement : ${ou}`,
    inconnue: `Je ne connais pas ma position. Départ de mon parcours : ${ou}`,
  };
  return [
    `Je suis en randonnée (${rando}).`,
    phrase[l.origine],
    l.altitude === null ? '' : `Altitude : environ ${Math.round(l.altitude)} m.`,
    lien ? `Carte${l.origine === 'inconnue' ? ' du départ' : ''} : https://maps.google.com/?q=${ou.replace(' ', '')}` : '',
  ].filter(Boolean).join('\n');
}

/** « ?& » : la forme comprise à la fois par Android et par l'iPhone. */
export const lienSms = (numero: string, message: string): string => `sms:${numero}?&body=${encodeURIComponent(message)}`;
