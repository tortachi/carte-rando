// Dénivelé et temps de marche.
import type { PointProfil, Reglages } from '../types';

/** Dénivelés positif et négatif ; `seuil` filtre le bruit du modèle de terrain. */
export function denivele(altitudes: (number | null)[], seuil = 8): { plus: number; moins: number } {
  let plus = 0;
  let moins = 0;
  let reference: number | null = null;
  for (const a of altitudes) {
    if (a === null) continue;
    if (reference === null) reference = a;
    else if (a - reference >= seuil) {
      plus += a - reference;
      reference = a;
    } else if (reference - a >= seuil) {
      moins += reference - a;
      reference = a;
    }
  }
  return { plus: Math.round(plus), moins: Math.round(moins) };
}

/** Aucune altitude, ou zéro partout : certains logiciels écrivent « 0 » faute de la connaître. */
export const sansRelief = (profil: Pick<PointProfil, 'alt'>[]): boolean => !profil.some((p) => p.alt);

/** Rang du premier point du profil à `d` ou au-delà, par dichotomie ; la longueur du profil s'il n'y en a pas. */
function rangA(profil: PointProfil[], d: number): number {
  let [bas, haut] = [0, profil.length];
  while (bas < haut) {
    const m = (bas + haut) >> 1;
    if (profil[m]!.d < d) bas = m + 1;
    else haut = m;
  }
  return bas;
}

/** Altitude à la distance `d`, par interpolation ; null si inconnue. */
export function altitudeA(profil: PointProfil[], d: number): number | null {
  const i = rangA(profil, d);
  if (i === profil.length) return profil.at(-1)?.alt ?? null;
  const b = profil[i]!;
  const a = profil[i - 1] ?? b;
  if (a.alt === null || b.alt === null) return null;
  return b.d === a.d ? b.alt : a.alt + ((b.alt - a.alt) * (d - a.d)) / (b.d - a.d);
}

export interface Restant {
  metres: number;
  plus: number;
  moins: number;
  /** Faux si le relief manque : le temps ne compte alors que la distance. */
  reliefConnu: boolean;
  heures: number;
}

type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh'>;

/** On perd plus vite de l'altitude qu'on n'en gagne : 500 m par heure pour 400 m en montée. */
const DESCENTE_PAR_MONTEE = 1.25;
/** Assez long pour ignorer le bruit du relief, assez court pour voir une pente raide. */
const MORCEAU_M = 250;

/** Heures à ajouter au temps à plat quand la descente est trop raide pour garder l'allure ; 0 en pente douce. */
export const freinage = (metres: number, moins: number, { vitesseKmh, monteeMh }: Allure): number =>
  Math.max(0, moins / (monteeMh * DESCENTE_PAR_MONTEE) - metres / 1000 / vitesseKmh);

/** Le même, morceau par morceau ; `retour` : le tracé est suivi à l'envers, ses montées se descendent. */
export function freinageSur(profil: PointProfil[], de: number, a: number, allure: Allure, retour = false): number {
  let heures = 0;
  let avant = { d: de, alt: altitudeA(profil, de) };
  // Des coupes toujours aux mêmes endroits : le temps d'une étape ne dépend pas d'où on la regarde.
  while (avant.d < a) {
    const d = Math.min(a, (Math.floor(avant.d / MORCEAU_M) + 1) * MORCEAU_M);
    const alt = altitudeA(profil, d);
    if (alt !== null && avant.alt !== null) heures += freinage(d - avant.d, (avant.alt - alt) * (retour ? -1 : 1), allure);
    avant = { d, alt };
  }
  return heures;
}

/** Temps sans les pauses : distance à la vitesse choisie, plus le temps de montée, plus celui des descentes raides. */
export function tempsRestant(
  profil: PointProfil[],
  de: number,
  a: number,
  allure: Allure,
): Restant {
  const { vitesseKmh, monteeMh } = allure;
  const metres = Math.max(0, a - de);
  const reliefConnu = !sansRelief(profil);
  const altitudes = reliefConnu && metres > 0
    ? [altitudeA(profil, de), ...profil.slice(rangA(profil, de), rangA(profil, a)).filter((p) => p.d > de).map((p) => p.alt), altitudeA(profil, a)]
    : [];
  const { plus, moins } = denivele(altitudes);
  return { metres, plus, moins, reliefConnu, heures: metres / 1000 / vitesseKmh + plus / monteeMh + (reliefConnu ? freinageSur(profil, de, a, allure) : 0) };
}

/** En dessous, l'hébergement est au bord du chemin. */
const DETOUR_M = 50;
/** Ajoute la marche du tracé jusqu'à l'hébergement, à vol d'oiseau et à plat : un minimum. */
export const avecDetour = (t: Restant, ecart = 0, { vitesseKmh }: Pick<Allure, 'vitesseKmh'>): Restant =>
  ecart > DETOUR_M ? { ...t, metres: t.metres + ecart, heures: t.heures + ecart / 1000 / vitesseKmh } : t;
/** « dont 800 m hors du tracé » ; vide si l'hébergement est au bord. */
export const direDetour = (ecart = 0): string => (ecart > DETOUR_M ? `dont ${Math.round(ecart / 10) * 10} m au moins hors du tracé` : '');

export const formaterDistance = (m: number): string =>
  `${(m / 1000).toFixed(m < 10_000 ? 1 : 0).replace('.', ',')} km`;

export function formaterDuree(heures: number): string {
  const minutes = Math.round(heures * 60);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** Lever et coucher du soleil (formules NOAA), calculés sans réseau ; null s'il n'y en a pas ce jour-là. */
export function soleil([lon, lat]: [number, number], date = new Date()): { lever: Date; coucher: Date } | null {
  const rad = (x: number) => (x * Math.PI) / 180;
  const jour = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const n = (jour - Date.UTC(date.getFullYear(), 0, 1)) / 86_400_000;
  const g = ((2 * Math.PI) / 365) * (n + 0.5);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const c = Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(dec)) - Math.tan(rad(lat)) * Math.tan(dec);
  if (Math.abs(c) > 1) return null;
  const angle = (Math.acos(c) * 180) / Math.PI;
  const a = (h: number) => new Date(jour + (720 - 4 * (lon + h) - eq) * 60_000);
  return { lever: a(angle), coucher: a(-angle) };
}

/** Pourquoi une arrivée aujourd'hui ou cette nuit se fera sans jour ; null s'il fera jour. Après minuit, la nuit en cours compte aussi. */
export function arriveeSansJour(p: [number, number], arrivee: Date, maintenant = new Date()): string | null {
  const s = soleil(p, maintenant);
  if (!s) return null;
  if (arrivee > s.coucher) return `après le coucher du soleil (${formaterHeure(s.coucher)})`;
  return arrivee < s.lever ? `avant le lever du soleil (${formaterHeure(s.lever)})` : null;
}

export const coucherSoleil = (p: [number, number], date = new Date()): Date | null => soleil(p, date)?.coucher ?? null;

/** Pauses comptées dans l'heure limite de départ : 15 minutes par heure de marche. */
export const PART_PAUSES = 0.25;

/** Heure à laquelle partir au plus tard pour arriver avant la nuit ; `deNuit` si le jour est trop court. */
export function departLimite(p: [number, number], date: string, heures: number): { limite: Date; deNuit: boolean } | null {
  const s = soleil(p, new Date(`${date}T12:00:00`));
  if (!s) return null;
  const limite = new Date(s.coucher.getTime() - heures * (1 + PART_PAUSES) * 3_600_000);
  return { limite, deNuit: limite < s.lever };
}

export const formaterHeure = (d: Date, fuseau?: string | undefined): string => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', ...(fuseau ? { timeZone: fuseau } : {}) });
