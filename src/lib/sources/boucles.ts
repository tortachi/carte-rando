// Boucles proposées autour d'un départ : par les sentiers de la BD TOPO, loin des routes, sans repasser au même endroit.
import type { Position, Reglages } from '../../types';
import { distance } from '../geo';
import { azimutVers } from '../panorama';
import { Tas } from '../tas';
import { denivele } from '../temps';
import { degresLat, degresLon, lireCouche, parLots, type Emprise, type Entite } from './bdtopo';

export interface Boucle {
  ligne: Position[];
  altitudes: (number | null)[];
  metres: number;
  plus: number;
  /** Heures de marche, sans les pauses. */
  heures: number;
  haut: number | null;
  /** Part de sentiers et de chemins, de 0 à 1. */
  sentiers: number;
  /** Part marchée deux fois, de 0 à 1. */
  repasse: number;
  /** Direction générale depuis le départ, en degrés. */
  cap: number;
}

export type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh'>;

export class SansDepart extends Error {}

export const FILTRE = "nature IN ('Sentier','Chemin','Escalier','Route empierrée','Route à 1 chaussée')";
export const CHAMPS = 'cleabs,nature,importance,etat_de_l_objet,acces_pieton,geometrie';
const TUILE_M = 4000;
const MAX_DEPART_M = 500;
const SECTEURS = 12;
export const HEURES_MAX = 8;

export interface Arete { a: number; b: number; points: Position[]; altitudes: (number | null)[]; metres: number; montee: [number, number]; gene: number; sentier: boolean }

/** Combien un tronçon coûte de plus qu'un sentier de même durée. Une grande route ne sert qu'à passer d'un chemin à l'autre. */
function gene(nature: string, importance: number): number {
  if (nature === 'Route empierrée') return 1.15;
  if (nature !== 'Route à 1 chaussée') return 1;
  return importance >= 5 ? 2.2 : importance === 4 ? 4 : 8;
}

/** Un tronçon tel qu'il se garde : le reste s'en déduit. */
export type Troncon = Pick<Arete, 'points' | 'altitudes' | 'gene' | 'sentier'>;

/** Tronçons marchables de la BD TOPO, sans doublon. */
export function lireTroncons(entites: Entite[]): Troncon[] {
  const troncons: Troncon[] = [];
  const vues = new Set<unknown>();
  for (const { properties: p, geometry } of entites) {
    if (vues.has(p.cleabs) || geometry?.type !== 'LineString') continue;
    vues.add(p.cleabs);
    // « Passage difficile » : gué, échelle, éboulis… on n'y envoie personne sans le savoir.
    if ((p.etat_de_l_objet && p.etat_de_l_objet !== 'En service') || (p.acces_pieton && p.acces_pieton !== 'Libre')) continue;
    const c = geometry.coordinates as number[][];
    if (c.length < 2) continue;
    const nature = String(p.nature);
    troncons.push({
      points: c.map((x): Position => [x[0]!, x[1]!]),
      // L'IGN écrit -1000 quand l'altitude est inconnue.
      altitudes: c.map((x) => (x[2] !== undefined && x[2] > -500 ? x[2] : null)),
      gene: gene(nature, Number(p.importance)), sentier: nature !== 'Route à 1 chaussée',
    });
  }
  return troncons;
}

/** Relie les tronçons entre eux par leurs bouts. */
export function assemblerReseau(troncons: Troncon[]) {
  const noeuds: Position[] = [];
  const indices = new Map<string, number>();
  const aretes: Arete[] = [];
  const voisins: number[][] = [];
  const noeud = (p: Position): number => {
    const cle = `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
    const connu = indices.get(cle);
    if (connu !== undefined) return connu;
    const i = noeuds.push([p[0], p[1]]) - 1;
    voisins.push([]);
    indices.set(cle, i);
    return i;
  };
  for (const t of troncons) {
    const z = denivele(t.altitudes, 3);
    const [a, b] = [noeud(t.points[0]!), noeud(t.points.at(-1)!)];
    const i = aretes.push({ ...t, a, b, montee: [z.plus, z.moins], metres: t.points.reduce((s, x, k) => (k ? s + distance(t.points[k - 1]!, x) : 0), 0) }) - 1;
    voisins[a]!.push(i);
    voisins[b]!.push(i);
  }
  return { noeuds, aretes, voisins };
}

export const lireReseau = (entites: Entite[]) => assemblerReseau(lireTroncons(entites));

export type Reseau = ReturnType<typeof lireReseau>;
const temps = (e: Arete, de: number, { vitesseKmh, monteeMh }: Allure): number => e.metres / 1000 / vitesseKmh + e.montee[e.a === de ? 0 : 1] / monteeMh;

/** Plus courts chemins depuis `depart` ; `poids` : combien un tronçon coûte en plus, Infinity pour l'interdire. */
export function parcourir({ noeuds, aretes, voisins }: Reseau, depart: number, allure: Allure, maxHeures: number, poids?: (i: number) => number, but = -1) {
  const cout = new Float64Array(noeuds.length).fill(Infinity);
  const heures = new Float64Array(noeuds.length);
  const venu = new Int32Array(noeuds.length).fill(-1);
  const tas = new Tas();
  cout[depart] = 0;
  tas.ajouter([0, depart]);
  for (let x = tas.retirer(); x; x = tas.retirer()) {
    const [c, n] = x;
    if (n === but) break;
    if (c > cout[n]!) continue;
    for (const i of voisins[n]!) {
      const e = aretes[i]!;
      const autre = e.a === n ? e.b : e.a;
      const t = temps(e, n, allure);
      const total = c + t * e.gene * (poids?.(i) ?? 1);
      if (total >= cout[autre]! || heures[n]! + t > maxHeures) continue;
      cout[autre] = total;
      heures[autre] = heures[n]! + t;
      venu[autre] = i;
      tas.ajouter([total, autre]);
    }
  }
  /** Tronçons de `depart` à `n`, dans l'ordre ; null s'il n'est pas atteint. */
  const vers = (n: number): number[] | null => {
    if (cout[n] === Infinity) return null;
    const suite: number[] = [];
    for (let i = venu[n]!; n !== depart; i = venu[n]!) {
      suite.push(i);
      n = aretes[i]!.a === n ? aretes[i]!.b : aretes[i]!.a;
    }
    return suite.reverse();
  };
  return { cout, heures, vers };
}

export function decrire({ noeuds, aretes }: Reseau, depart: number, suite: number[], allure: Allure): Boucle {
  const ligne: Position[] = [noeuds[depart]!];
  const altitudes: (number | null)[] = [aretes[suite[0]!]!.a === depart ? aretes[suite[0]!]!.altitudes[0]! : aretes[suite[0]!]!.altitudes.at(-1)!];
  const vus = new Set<number>();
  let [n, metres, sentiers, repasse, gauche, bas] = [depart, 0, 0, 0, 0, 0];
  for (const i of suite) {
    const e = aretes[i]!;
    const direct = e.a === n;
    n = direct ? e.b : e.a;
    metres += e.metres;
    if (e.sentier) sentiers += e.metres;
    if (vus.has(i)) repasse += e.metres;
    vus.add(i);
    const points = direct ? e.points : e.points.slice().reverse();
    const alts = direct ? e.altitudes : e.altitudes.slice().reverse();
    points.slice(1).forEach((p, k) => {
      ligne.push(p);
      altitudes.push(alts[k + 1]!);
      gauche += p[0];
      bas += p[1];
    });
  }
  const { plus } = denivele(altitudes);
  return {
    ligne, altitudes, metres, plus,
    heures: metres / 1000 / allure.vitesseKmh + plus / allure.monteeMh,
    haut: altitudes.reduce<number | null>((m, a) => (a !== null && (m === null || a > m) ? a : m), null),
    sentiers: sentiers / metres, repasse: repasse / metres,
    cap: azimutVers(noeuds[depart]!, [gauche / (ligne.length - 1), bas / (ligne.length - 1)]),
  };
}

/** Au retour, les tronçons de l'aller ne servent qu'en dernier recours. */
const evite = (aller: number[]): ((i: number) => number) => {
  const deja = new Set(aller);
  return (i) => (deja.has(i) ? 6 : 1);
};

/** Jusqu'à trois boucles différentes d'environ `heures`, les plus agréables d'abord. */
export function trouverBoucles(entites: Entite[], depart: Position, heures: number, allure: Allure, monteeMax = Infinity): Boucle[] {
  const reseau = lireReseau(entites);
  const { noeuds, voisins } = reseau;
  // Le carrefour le plus proche peut être un bout de chemin isolé : on prend le premier qui mène quelque part.
  const proches = noeuds.map((p, i) => ({ i, m: distance(p, depart) })).filter((x) => x.m <= MAX_DEPART_M).sort((a, b) => a.m - b.m).slice(0, 30);
  let ici = -1;
  let aller: ReturnType<typeof parcourir> | undefined;
  for (const { i } of proches) {
    const essai = parcourir(reseau, i, allure, heures * 0.6);
    if (essai.cout.reduce((n, c) => n + Number(c < Infinity), 0) < 50) continue;
    [ici, aller] = [i, essai];
    break;
  }
  if (!aller) throw new SansDepart();

  // Un but par direction et par distance : là où l'on arrive avec le moins de route.
  const buts = new Map<string, { n: number; note: number }>();
  noeuds.forEach((p, n) => {
    const part = aller.heures[n]! / heures;
    if (aller.cout[n] === Infinity || part < 0.25 || part >= 0.55 || voisins[n]!.length < 3) return;
    const cle = `${Math.floor((azimutVers(depart, p) / 360) * SECTEURS)}/${Math.floor(part * 10)}`;
    const note = aller.cout[n]! / aller.heures[n]!;
    if (note < (buts.get(cle)?.note ?? Infinity)) buts.set(cle, { n, note });
  });

  const candidates: { boucle: Boucle; troncons: Set<number>; note: number }[] = [];
  for (const { n } of buts.values()) {
    const va = aller.vers(n);
    const vient = va?.length ? parcourir(reseau, n, allure, heures, evite(va), ici).vers(ici) : null;
    if (!va || !vient?.length) continue;
    const boucle = decrire(reseau, ici, [...va, ...vient], allure);
    const ecart = Math.abs(boucle.heures / heures - 1);
    if (ecart > 0.25 || boucle.repasse > 0.25 || boucle.plus > monteeMax) continue;
    candidates.push({ boucle, troncons: new Set([...va, ...vient]), note: boucle.sentiers - 1.5 * boucle.repasse - ecart });
  }
  const retenues: typeof candidates = [];
  for (const c of candidates.sort((x, y) => y.note - x.note)) {
    const semblable = retenues.some((r) => [...c.troncons].filter((t) => r.troncons.has(t)).length > 0.5 * Math.min(c.troncons.size, r.troncons.size));
    if (!semblable && retenues.push(c) === 3) break;
  }
  return retenues.map((r) => r.boucle);
}

/** Tuiles qui couvrent ce qu'on peut atteindre : une boucle revient, on ne s'éloigne guère de plus du tiers de sa longueur. */
export function tuilesAutour([lon, lat]: Position, heures: number, { vitesseKmh }: Allure): Emprise[] {
  const n = Math.max(1, Math.ceil((2 * heures * vitesseKmh * 1000) / 3 / TUILE_M));
  const [x, y] = [degresLon(TUILE_M, lat), degresLat(TUILE_M)];
  const [ouest, sud] = [lon - (n * x) / 2, lat - (n * y) / 2];
  return Array.from({ length: n * n }, (_, i): Emprise => [ouest + (i % n) * x, sud + Math.floor(i / n) * y, ouest + ((i % n) + 1) * x, sud + (Math.floor(i / n) + 1) * y]);
}

export async function bouclesAutour([depart]: Position[], { heures, monteeMax, ...allure }: Allure & { heures: number; monteeMax?: number | undefined }): Promise<Boucle[]> {
  const lots = await parLots(tuilesAutour(depart!, heures, allure), (e) => lireCouche('troncon_de_route', e, FILTRE, CHAMPS), 4);
  return trouverBoucles(lots.flat(), depart!, heures, allure, monteeMax);
}
