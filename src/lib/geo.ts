// Géométrie des tracés : longueurs, assemblage, position le long du parcours.
import type { Position } from '../types';

const RAD = Math.PI / 180;
/** Rayon moyen de la Terre, le même que Turf, à qui les tests comparent. */
const TERRE_M = 6_371_008.8;
/** À vol d'oiseau, en mètres (haversine) ; écrite ici car Turf vérifie ses entrées à chaque appel, et on l'appelle des millions de fois. */
export function distance(a: Position, b: Position): number {
  const h = Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 + Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2 * Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD);
  return 2 * TERRE_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Distances cumulées le long d'une ligne, en mètres. */
export function cumul(ligne: Position[]): number[] {
  const d = [0];
  for (let i = 1; i < ligne.length; i++) d.push(d[i - 1]! + distance(ligne[i - 1]!, ligne[i]!));
  return d;
}

const cumulsConnus = new WeakMap<Position[], number[]>();
/** Les mêmes, gardées d'un appel à l'autre ; refaites si la ligne a été prolongée. */
function cumulGarde(ligne: Position[]): number[] {
  const connu = cumulsConnus.get(ligne);
  if (connu?.length === Math.max(1, ligne.length)) return connu;
  const d = cumul(ligne);
  cumulsConnus.set(ligne, d);
  return d;
}

export const longueur = (ligne: Position[]): number => cumulGarde(ligne).at(-1)!;

/** Point situé à `d` mètres du départ. */
export function positionA(ligne: Position[], d: number): Position {
  if (ligne.length < 2) return ligne[0]!;
  const dist = cumulGarde(ligne);
  // Premier sommet au-delà de `d`, par dichotomie : on la demande des milliers de fois en proposant des bivouacs.
  let [bas, haut] = [0, dist.length - 1];
  if (d <= 0) return ligne[0]!;
  if (d >= dist[haut]!) return ligne[haut]!;
  while (bas < haut) {
    const m = (bas + haut) >> 1;
    if (dist[m]! < d) bas = m + 1;
    else haut = m;
  }
  const [a, b] = [ligne[bas - 1]!, ligne[bas]!];
  const f = (d - dist[bas - 1]!) / (dist[bas]! - dist[bas - 1]!);
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** Rang du premier sommet à `d` mètres ou plus ; strictement au-delà si `apres`. */
function rangA(dist: number[], d: number, apres: boolean): number {
  let [bas, haut] = [0, dist.length];
  while (bas < haut) {
    const m = (bas + haut) >> 1;
    if (apres ? dist[m]! <= d : dist[m]! < d) bas = m + 1;
    else haut = m;
  }
  return bas;
}

/** Partie de la ligne entre deux distances. Par dichotomie : Turf repart du début à chaque appel, et il y en a un par pente raide. */
export function extraire(ligne: Position[], de: number, a: number): Position[] {
  const dist = cumulGarde(ligne);
  const total = dist.at(-1)!;
  if (de > total) throw new Error('Portion hors du tracé');
  const debut = Math.max(0, de);
  const fin = Math.max(debut, Math.min(a, total));
  return [positionA(ligne, debut), ...ligne.slice(rangA(dist, debut, true), rangA(dist, fin, false)), positionA(ligne, fin)];
}

interface Bloc {
  ligne: Position[];
  depart: number;
  ouest: number;
  sud: number;
  est: number;
  nord: number;
}

const blocsConnus = new WeakMap<Position[], Bloc[]>();
const borner = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** La ligne découpée en blocs de 100 segments, avec leur emprise ; calculé une fois par tracé. */
function blocsDe(ligne: Position[]): Bloc[] {
  let blocs = blocsConnus.get(ligne);
  if (blocs) return blocs;
  blocs = [];
  let depart = 0;
  for (let i = 0; i < ligne.length - 1; i += 100) {
    const bout = ligne.slice(i, i + 101);
    const x = bout.map((p) => p[0]);
    const y = bout.map((p) => p[1]);
    blocs.push({ ligne: bout, depart, ouest: Math.min(...x), sud: Math.min(...y), est: Math.max(...x), nord: Math.max(...y) });
    depart += longueur(bout);
  }
  blocsConnus.set(ligne, blocs);
  return blocs;
}

/** Le plus proche dans un bloc : trouvé sur un plan local (Turf, segment par segment, figeait le téléphone près d'une seconde), puis mesuré pour de vrai. */
function projeterBloc({ ligne, depart, sud, nord }: Bloc, p: Position): { ecart: number; d: number } {
  // Une longitude est plus courte vers le nord : on prend la latitude à mi-chemin entre le point et le bloc.
  const k = Math.cos(((p[1] + borner(p[1], sud, nord)) / 2) * RAD);
  let mini = Infinity;
  let i = 0;
  let t = 0;
  for (let j = 0; j < ligne.length - 1; j++) {
    const [a, b] = [ligne[j]!, ligne[j + 1]!];
    const ax = (a[0] - p[0]) * k;
    const ay = a[1] - p[1];
    const vx = (b[0] - a[0]) * k;
    const vy = b[1] - a[1];
    const carre = vx * vx + vy * vy;
    const u = carre ? borner(-(ax * vx + ay * vy) / carre, 0, 1) : 0;
    const m = (ax + u * vx) ** 2 + (ay + u * vy) ** 2;
    if (m < mini) [mini, i, t] = [m, j, u];
  }
  const [a, b] = [ligne[i]!, ligne[i + 1]!];
  const d = cumulGarde(ligne);
  return { ecart: distance(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]), d: depart + d[i]! + t * (d[i + 1]! - d[i]!) };
}

/**
 * Point du tracé le plus proche : écart au tracé et distance depuis le départ.
 * Seuls les blocs assez proches sont examinés : un long itinéraire a plus de 10 000 points.
 */
export function projeter(ligne: Position[], p: Position): { ecart: number; d: number } {
  const candidats = blocsDe(ligne)
    .map((b) => ({ b, mini: distance(p, [borner(p[0], b.ouest, b.est), borner(p[1], b.sud, b.nord)]) }))
    .sort((x, y) => x.mini - y.mini);
  let meilleur = { ecart: Infinity, d: 0 };
  for (const { b, mini } of candidats) {
    if (mini > meilleur.ecart) break;
    const r = projeterBloc(b, p);
    if (r.ecart < meilleur.ecart) meilleur = r;
  }
  return meilleur;
}

/** Demi-largeur de la recherche autour de la dernière position connue, en mètres : autant en avant qu'en arrière. */
const FENETRE = 1000;
/** Deux passages dont les écarts diffèrent de moins que cela sont départagés par la continuité, pas par le GPS. */
const TOLERANCE = 10;
/** Un recul doit être plus court de tant qu'une avance pour être préféré : au bout d'un aller-retour, on repart. */
const PRIX_DU_RECUL = 60;

interface Situation {
  ecart: number;
  d: number;
}

/**
 * Passages du tracé près de `p`, entre les distances `de` et `a` : un par suite de segments
 * dont l'écart ne dépasse pas le meilleur de plus de `tolerance`. Calcul sur un plan local, exact à cette échelle.
 */
function passages(ligne: Position[], d: number[], p: Position, de: number, a: number, tolerance: number): Situation[] {
  const parLat = 111_195;
  const parLon = parLat * Math.cos((p[1] * Math.PI) / 180);
  const points: Situation[] = [];
  for (let i = 0; i < ligne.length - 1; i++) {
    const [d0, d1] = [d[i]!, d[i + 1]!];
    if (d1 < de || d0 > a) continue;
    const ax = (ligne[i]![0] - p[0]) * parLon;
    const ay = (ligne[i]![1] - p[1]) * parLat;
    const vx = (ligne[i + 1]![0] - ligne[i]![0]) * parLon;
    const vy = (ligne[i + 1]![1] - ligne[i]![1]) * parLat;
    const carre = vx * vx + vy * vy;
    const t = carre ? borner(-(ax * vx + ay * vy) / carre, 0, 1) : 0;
    points.push({ ecart: Math.hypot(ax + t * vx, ay + t * vy), d: d0 + t * (d1 - d0) });
  }
  const mini = points.reduce((m, x) => Math.min(m, x.ecart), Infinity);
  const trouves: Situation[] = [];
  let suite = false;
  for (const x of points) {
    if (x.ecart > mini + tolerance) {
      suite = false;
      continue;
    }
    // Au bout d'un aller-retour, les deux passages se suivent : la distance parcourue les sépare.
    if (!suite || x.d - trouves.at(-1)!.d > 3 * TOLERANCE) trouves.push(x);
    else if (x.ecart < trouves.at(-1)!.ecart) trouves[trouves.length - 1] = x;
    suite = true;
  }
  return trouves;
}

/**
 * Position le long du tracé. Quand le parcours repasse au même endroit (aller-retour, boucle), on garde
 * le passage le plus proche de la dernière position connue, en avant ou en arrière (demi-tour).
 * Sans position connue, on prend le premier : au départ d'une boucle, l'arrivée est au même endroit.
 */
export function situer(ligne: Position[], d: number[], p: Position, avant: number | null): Situation {
  if (avant === null) return passages(ligne, d, p, 0, Infinity, 30)[0] ?? projeter(ligne, p);
  const cout = (x: Situation) => (x.d >= avant ? x.d - avant : avant - x.d + PRIX_DU_RECUL);
  const plusProche = (liste: Situation[]) => liste.reduce<Situation | null>((m, x) => (!m || cout(x) < cout(m) ? x : m), null);
  const global = projeter(ligne, p);
  const pres = plusProche(passages(ligne, d, p, avant - FENETRE, avant + FENETRE, TOLERANCE));
  // Hors de la fenêtre après une longue coupure du GPS : on cherche sur tout le parcours.
  if (pres && pres.ecart <= global.ecart + 30) return pres;
  return plusProche(passages(ligne, d, p, 0, Infinity, TOLERANCE)) ?? global;
}

/** Points espacés d'environ `pas` mètres, extrémités comprises. */
export function echantillonner(ligne: Position[], pas: number): Position[] {
  if (ligne.length < 2) return ligne.slice();
  const sortie: Position[] = [ligne[0]!];
  let reste = pas;
  for (let i = 1; i < ligne.length; i++) {
    let a = ligne[i - 1]!;
    const b = ligne[i]!;
    let long = distance(a, b);
    while (long >= reste) {
      const f = reste / long;
      a = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      sortie.push(a);
      long -= reste;
      reste = pas;
    }
    reste -= long;
  }
  const fin = ligne.at(-1)!;
  if (distance(sortie.at(-1)!, fin) > 1) sortie.push(fin);
  return sortie;
}

/**
 * Raccorde des tronçons donnés dans l'ordre de marche (GPX, Waymarked Trails).
 * Un trou de plus de `tolerance` mètres ouvre un nouveau morceau : aucun chemin n'est inventé.
 */
export function chainerDansLOrdre(troncons: Position[][], tolerance = 60, ordreDuFichier = false): Position[][] {
  const morceaux: Position[][] = [];
  let courant: Position[] | null = null;
  let raccords = 0;
  for (const t of troncons) {
    if (t.length < 2) continue;
    if (!courant) {
      courant = t.slice();
      raccords = 0;
      continue;
    }
    const choix: { ecart: number; retournerCourant: boolean; retourner: boolean }[] = [
      { ecart: distance(courant.at(-1)!, t[0]!), retournerCourant: false, retourner: false },
      { ecart: distance(courant.at(-1)!, t.at(-1)!), retournerCourant: false, retourner: true },
    ];
    // Le premier tronçon peut lui-même être à l'envers.
    if (raccords === 0) {
      choix.push(
        { ecart: distance(courant[0]!, t[0]!), retournerCourant: true, retourner: false },
        { ecart: distance(courant[0]!, t.at(-1)!), retournerCourant: true, retourner: true },
      );
    }
    const meilleur = choix.sort((a, b) => a.ecart - b.ecart)[0]!;
    if (meilleur.ecart > tolerance) {
      morceaux.push(courant);
      courant = t.slice();
      raccords = 0;
      continue;
    }
    if (meilleur.retournerCourant) courant.reverse();
    const suite = meilleur.retourner ? t.slice().reverse() : t;
    // Pas de push(...) : au-delà de 100 000 points environ, les arguments débordent la pile.
    courant = courant.concat(suite.slice(meilleur.ecart < 1 ? 1 : 0));
    raccords++;
  }
  if (courant) morceaux.push(courant);
  return ordreDuFichier ? morceaux : morceaux.sort((a, b) => longueur(b) - longueur(a));
}

/**
 * Raccorde des tronçons sans ordre (IGN) : on cherche le plus long chemin qui n'emprunte aucun
 * tronçon deux fois, ce qui écarte les variantes et les culs-de-sac, puis on recommence avec le reste.
 * La recherche est bornée pour rester rapide sur les grands itinéraires.
 */
export function assembler(troncons: Position[][], tolerance = 25): Position[][] {
  const noeuds: Position[] = [];
  const noeud = (p: Position): number => {
    const i = noeuds.findIndex((q) => Math.abs(q[1] - p[1]) < 0.001 && distance(p, q) <= tolerance);
    if (i >= 0) return i;
    return noeuds.push(p) - 1;
  };
  let aretes = troncons
    .filter((t) => t.length > 1)
    .map((t) => ({ a: noeud(t[0]!), b: noeud(t.at(-1)!), ligne: t, long: longueur(t) }))
    .sort((x, y) => y.long - x.long);

  const morceaux: Position[][] = [];
  while (aretes.length) {
    const voisins = new Map<number, number[]>();
    aretes.forEach((e, i) => {
      for (const n of new Set([e.a, e.b])) voisins.set(n, [...(voisins.get(n) ?? []), i]);
    });
    const bouts = [...voisins.keys()].filter((n) => voisins.get(n)!.length === 1);
    const prises = new Array<boolean>(aretes.length).fill(false);
    const chemin: { i: number; envers: boolean }[] = [];
    let record: typeof chemin = [];
    let longueurRecord = 0;
    let budget = 100_000;

    const explorer = (ici: number, total: number): void => {
      if (total > longueurRecord) {
        longueurRecord = total;
        record = chemin.slice();
      }
      for (const i of voisins.get(ici) ?? []) {
        if (prises[i] || budget-- <= 0) continue;
        const e = aretes[i]!;
        const envers = e.a !== ici;
        prises[i] = true;
        chemin.push({ i, envers });
        explorer(envers ? e.a : e.b, total + e.long);
        chemin.pop();
        prises[i] = false;
      }
    };
    for (const depart of bouts.length ? bouts : [aretes[0]!.a]) explorer(depart, 0);

    const ligne: Position[] = [];
    for (const { i, envers } of record) {
      const t = envers ? aretes[i]!.ligne.slice().reverse() : aretes[i]!.ligne;
      ligne.push(...(ligne.length ? t.slice(1) : t));
    }
    if (ligne.length > 1) morceaux.push(ligne);
    const utilisees = new Set(record.map((x) => x.i));
    aretes = aretes.filter((_, i) => !utilisees.has(i));
    if (!utilisees.size) break;
  }
  return morceaux.sort((a, b) => longueur(b) - longueur(a));
}
