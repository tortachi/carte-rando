// Où partir ? Compare les itinéraires des massifs pour un mois et un nombre de jours, et découpe les plus longs.
import type { Reglages } from '../types';
import { heuresCumulees, heuresEntre, type Acces, type FicheItineraire } from './fiche';
import { PART_PAUSES, soleil } from './temps';

type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh' | 'heuresParJour'>;

export interface Morceau {
  de: Acces;
  a: Acces;
  heures: number;
  jours: number;
  plus: number;
  haut: number;
  /** Plus long que demandé : aucun accès connu ne permet de couper avant. */
  trop: boolean;
}

/** Marche possible entre le lever et le coucher du soleil au milieu du mois, pauses déduites, avec une heure de réserve. */
export function heuresDeJour(f: FicheItineraire, mois: number): number {
  const s = soleil(f.milieu, new Date(2027, mois, 15));
  return s ? Math.max(1, ((s.coucher.getTime() - s.lever.getTime()) / 3_600_000 - 1) / (1 + PART_PAUSES)) : 12;
}

/** Durée d'une journée de marche : celle voulue, ou moins si le jour est court. */
export const heuresUtiles = (f: FicheItineraire, mois: number, r: Allure): number => Math.min(r.heuresParJour, heuresDeJour(f, mois));

function mesurer(f: FicheItineraire, cumul: number[], de: Acces, a: Acces, parJour: number, jours: number): Morceau {
  const km = f.km.slice(Math.floor(de.d / 1000), Math.ceil(a.d / 1000));
  const heures = heuresEntre(cumul, de.d, a.d);
  // Un quart d'heure de trop par jour ne justifie pas une journée de plus.
  const n = Math.max(1, Math.ceil(heures / (parJour + 0.25) - 1e-6));
  return { de, a, heures, jours: n, plus: km.reduce((s, k) => s + k[1], 0), haut: Math.max(...km.map((k) => k[0])), trop: n > jours };
}

/** Peine à rejoindre un bout sans voiture, de 0 (gare) à 1 (rien de connu). */
const peine = (x: Acces): number => ({ train: 0, bateau: 0.1, car: 0.4, bout: 1 })[x.type] + x.ecart / 20_000;

/** Découpe tout l'itinéraire en morceaux de `jours` jours au plus, de préférence de gare à gare. */
export function decouper(f: FicheItineraire, jours: number, parJour: number, r: Allure): Morceau[] {
  const cumul = heuresCumulees(f, r);
  const n = f.acces.length;
  const cout: number[] = [0];
  const avant: number[] = [0];
  const vers: Morceau[] = [];
  for (let j = 1; j < n; j++) {
    cout[j] = Infinity;
    for (let i = j - 1; i >= 0; i--) {
      const m = mesurer(f, cumul, f.acces[i]!, f.acces[j]!, parJour, jours);
      const vide = Math.max(0, jours - m.heures / parJour) / jours;
      const c = cout[i]! + 0.6 + (m.trop ? 20 * (m.jours - jours) : vide * vide * 3) + (j < n - 1 ? peine(f.acces[j]!) * 1.5 : 0);
      if (c < cout[j]!) [cout[j], avant[j], vers[j]] = [c, i, m];
    }
  }
  const morceaux: Morceau[] = [];
  for (let j = n - 1; j > 0; j = avant[j]!) morceaux.unshift(vers[j]!);
  return morceaux;
}

export interface Conditions {
  /** Part des jours de neige au sol au point le plus haut, en %. */
  neige: number;
  pluie: number;
  /** Températures au point haut et, pour la chaleur, au plus bas des kilomètres. */
  tmin: number;
  tmax: number;
}

const GRADIENT = 0.006;

/** Climat du mois sur un morceau, ramené à ses propres altitudes. */
export function conditions(f: FicheItineraire, m: Pick<Morceau, 'de' | 'a' | 'haut'>, mois: number): Conditions | null {
  if (!f.climat?.length) return null;
  const milieu = (m.de.d + m.a.d) / 2;
  const c = f.climat.reduce((x, y) => (Math.abs(y.d - milieu) < Math.abs(x.d - milieu) ? y : x));
  const i = Math.min(c.neige.length - 1.001, Math.max(0, m.haut / 500));
  const [bas, haut] = [c.neige[Math.floor(i)]![mois]!, c.neige[Math.floor(i) + 1]![mois]!];
  const plusBas = Math.min(...f.km.slice(Math.floor(m.de.d / 1000), Math.ceil(m.a.d / 1000)).map((k) => k[0]));
  return {
    neige: Math.round(bas + (haut - bas) * (i % 1)), pluie: c.pluie[mois]!,
    tmin: Math.round(c.tmin[mois]! + (c.alt - m.haut) * GRADIENT), tmax: Math.round(c.tmax[mois]! + (c.alt - plusBas) * GRADIENT),
  };
}

export interface Suggestion {
  id: string;
  morceau: Morceau;
  entier: boolean;
  parJour: number;
  climat: Conditions | null;
  /** Part des kilomètres où planter une tente est interdit, de 0 à 1. */
  tenteInterdite: number;
  /** Pluie presque tous les jours, ou saison des cyclones. */
  humide: boolean;
  cyclones: boolean;
  /** « deconseille » : neige au sol plus d'un jour sur deux en haut. */
  verdict: 'bon' | 'prudence' | 'deconseille';
  note: number;
}

export interface Demande {
  mois: number;
  jours: number;
  reglages: Allure & Pick<Reglages, 'tente'>;
}

/** Océan Indien Sud : la saison officielle va de novembre à avril. */
export const saisonCyclonique = (f: FicheItineraire, mois: number): boolean => f.milieu[1] < -5 && f.milieu[1] > -30 && (mois >= 10 || mois <= 3);
const HUMIDE = 60;

function noter(f: FicheItineraire, m: Morceau, parJour: number, { mois, jours, reglages }: Demande): Omit<Suggestion, 'id'> {
  const climat = conditions(f, m, mois);
  const lettres = f.tente?.slice(Math.floor(m.de.d / 1000), Math.ceil(m.a.d / 1000)) ?? '';
  const tenteInterdite = lettres ? [...lettres].filter((x) => x === 'i').length / lettres.length : 0;
  const neige = climat?.neige ?? 0;
  const humide = (climat?.pluie ?? 0) >= HUMIDE;
  const cyclones = saisonCyclonique(f, mois);
  const chaud = Math.max(0, (climat?.tmax ?? 0) - 28) / 10;
  const froid = reglages.tente ? Math.max(0, 2 - (climat?.tmin ?? 10)) / 12 : 0;
  const entier = m.de.d === 0 && m.a.d >= f.total - 1;
  const note = (neige / 100) * 4 + ((climat?.pluie ?? 0) / 100) * 1.5 + chaud + froid
    + (reglages.tente && jours > 1 ? tenteInterdite * 1.2 : 0)
    + (peine(m.de) + peine(m.a)) * 0.6
    + Math.abs(jours - m.heures / parJour) * 0.5 + (m.trop ? 5 : 0) + (cyclones ? 1.5 : 0) - (entier ? 0.4 : 0);
  return { morceau: m, entier, parJour, climat, tenteInterdite, humide, cyclones, note, verdict: neige >= 50 ? 'deconseille' : neige >= 10 || humide || cyclones ? 'prudence' : 'bon' };
}

/** Le meilleur morceau de chaque itinéraire, le mieux noté d'abord ; ce qui est déconseillé vient à la fin. */
export function suggerer(fiches: Record<string, FicheItineraire>, demande: Demande, depuisKm: Record<string, number> = {}): Suggestion[] {
  return Object.entries(fiches).flatMap(([id, f]): Suggestion[] => {
    const parJour = heuresUtiles(f, demande.mois, demande.reglages);
    const cumul = heuresCumulees(f, demande.reglages);
    let mieux: Omit<Suggestion, 'id'> | null = null;
    f.acces.forEach((de, i) => de.d >= (depuisKm[id] ?? 0) * 1000 && f.acces.slice(i + 1).forEach((a) => {
      const m = mesurer(f, cumul, de, a, parJour, demande.jours);
      if (m.trop) return;
      const s = noter(f, m, parJour, demande);
      if (!mieux || s.note < mieux.note) mieux = s;
    }));
    return mieux ? [{ id, ...(mieux as Omit<Suggestion, 'id'>) }] : [];
  }).sort((a, b) => Number(a.verdict === 'deconseille') - Number(b.verdict === 'deconseille') || a.note - b.note);
}

/** Itinéraires qu'aucun accès connu ne permet de faire en `jours` jours, avec la durée du plus court morceau. */
export function tropLongs(fiches: Record<string, FicheItineraire>, { mois, jours, reglages }: Demande, depuisKm: Record<string, number> = {}): { id: string; jours: number }[] {
  return Object.entries(fiches).flatMap(([id, f]) => {
    const parJour = heuresUtiles(f, mois, reglages);
    const cumul = heuresCumulees(f, reglages);
    const durees = f.acces.slice(1).flatMap((a, i) => (f.acces[i]!.d >= (depuisKm[id] ?? 0) * 1000 ? [mesurer(f, cumul, f.acces[i]!, a, parJour, jours).jours] : []));
    const mini = Math.min(...durees);
    return mini > jours && Number.isFinite(mini) ? [{ id, jours: mini }] : [];
  });
}

/** Les mois sans neige, sans gel la nuit, sans pluie continuelle ni cyclone, et aux jours assez longs. */
export const bonsMois = (f: FicheItineraire, m: Pick<Morceau, 'de' | 'a' | 'haut'>): number[] =>
  Array.from({ length: 12 }, (_, k) => k).filter((k) => {
    const c = conditions(f, m, k);
    return c !== null && c.neige < 10 && c.pluie < HUMIDE && !saisonCyclonique(f, k) && heuresDeJour(f, k) >= 7 && c.tmin >= 0;
  });

const NOMS_MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const nomMois = (m: number): string => NOMS_MOIS[m]!;

/** « de juin à octobre », « de novembre à mars » : une suite de mois peut passer par le Nouvel An. */
export function direMois(mois: number[]): string {
  if (mois.length === 12) return 'toute l’année';
  if (!mois.length) return 'aucun mois sans réserve';
  const suites = mois.filter((m) => !mois.includes((m + 11) % 12)).map((debut) => {
    let fin = debut;
    while (mois.includes((fin + 1) % 12)) fin = (fin + 1) % 12;
    return debut === fin ? `en ${nomMois(debut)}` : `${/^[aâo]/.test(nomMois(debut)) ? 'd’' : 'de '}${nomMois(debut)} à ${nomMois(fin)}`;
  });
  return suites.join(' et ');
}

/** Prochain milieu de ce mois ; indéfini pour le mois en cours, où l'on part peut-être demain. */
export function departDuMois(mois: number, aujourdHui = new Date()): string | undefined {
  if (mois === aujourdHui.getMonth()) return undefined;
  const annee = aujourdHui.getFullYear() + (mois < aujourdHui.getMonth() ? 1 : 0);
  return `${annee}-${String(mois + 1).padStart(2, '0')}-15`;
}
