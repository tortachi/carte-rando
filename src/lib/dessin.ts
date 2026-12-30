// Tracer son parcours en touchant la carte : des points, reliés par les chemins de l'IGN ou en ligne droite.
import type { PointProfil, Position, Trace } from '../types';
import { extraireProfil } from './elevation';
import { distance, extraire, longueur, projeter } from './geo';

export interface Troncon {
  /** Du point précédent au suivant, extrémités comprises. */
  ligne: Position[];
  /** Hors chemin, tracé à vol d'oiseau. */
  droit: boolean;
  profil?: PointProfil[];
}

/** `troncons[i]` va de `points[i]` à `points[i + 1]`. */
export interface Dessin {
  points: Position[];
  troncons: Troncon[];
}

/** Tracé commencé, gardé sur le téléphone ; `base` est le parcours dont on fait une variante. */
export interface Brouillon {
  base: Trace | null;
  dessin: Dessin;
}

export const DESSIN_VIDE: Dessin = { points: [], troncons: [] };
/** Au-delà, le doigt n'était pas près d'un chemin : mieux vaut le dire que d'ajouter un détour. */
export const ACCROCHE_M = 300;
/** Une variante quitte et rejoint le parcours à cette distance au plus. */
export const SUR_PARCOURS_M = 60;

/** Calcule le chemin entre deux points ; rien s'il n'y en a pas. */
export type Chemin = (de: Position, a: Position) => Promise<Position[] | undefined>;

export class PasDeChemin extends Error {
  /** Le point précédent est lui-même loin de tout chemin : c'est lui qu'il faut déplacer. */
  constructor(readonly depart = false) {
    super('Pas de chemin');
  }
}

/** `libre` : la ligne part exactement de `de`, même si le chemin commence un peu plus loin. */
async function relier(de: Position, a: Position, droit: boolean, chemin: Chemin, libre = true): Promise<Troncon> {
  if (droit) return { ligne: [de, a], droit };
  const l = await chemin(de, a);
  if (l?.[0] && distance(l[0], de) > ACCROCHE_M) throw new PasDeChemin(true);
  if (!l || l.length < 2 || distance(l.at(-1)!, a) > ACCROCHE_M) throw new PasDeChemin();
  return { ligne: libre && distance(l[0]!, de) > 0.5 ? [de, ...l] : l, droit };
}

export async function ajouter(d: Dessin, p: Position, droit: boolean, chemin: Chemin): Promise<Dessin> {
  const dernier = d.points.at(-1);
  if (!dernier) return { points: [p], troncons: [] };
  if (distance(dernier, p) < 5) return d;
  // Le tout premier point se pose sur le chemin ; les suivants y sont déjà.
  const t = await relier(dernier, p, droit, chemin, d.troncons.length > 0);
  return { points: [...d.points.slice(0, -1), t.ligne[0]!, t.ligne.at(-1)!], troncons: [...d.troncons, t] };
}

/** Déplace un point : les tronçons qui le touchent sont recalculés, chacun à sa façon (chemin ou ligne droite). */
export async function deplacer(d: Dessin, i: number, p: Position, chemin: Chemin): Promise<Dessin> {
  const [avant, apres] = [d.troncons[i - 1], d.troncons[i]];
  const entree = avant && (await relier(d.points[i - 1]!, p, avant.droit, chemin));
  const ici = entree?.ligne.at(-1) ?? p;
  const sortie = apres && (await relier(ici, d.points[i + 1]!, apres.droit, chemin, i > 0));
  const points = d.points.slice();
  points[i] = sortie?.ligne[0] ?? ici;
  // Le chemin peut finir à quelques mètres du point suivant : la ligne va jusqu'à lui.
  if (sortie && distance(sortie.ligne.at(-1)!, points[i + 1]!) > 0.5) sortie.ligne = [...sortie.ligne, points[i + 1]!];
  return { points, troncons: d.troncons.map((t, k) => (k === i - 1 ? entree! : k === i ? sortie! : t)) };
}

/** Retire un point ; ses deux voisins sont reliés entre eux. */
export async function retirer(d: Dessin, i: number, chemin: Chemin): Promise<Dessin> {
  const points = d.points.filter((_, k) => k !== i);
  if (i === 0) return { points, troncons: d.troncons.slice(1) };
  if (i === d.points.length - 1) return { points, troncons: d.troncons.slice(0, -1) };
  const t = await relier(d.points[i - 1]!, d.points[i + 1]!, d.troncons[i - 1]!.droit && d.troncons[i]!.droit, chemin);
  if (distance(t.ligne.at(-1)!, d.points[i + 1]!) > 0.5) t.ligne = [...t.ligne, d.points[i + 1]!];
  return { points, troncons: [...d.troncons.slice(0, i - 1), t, ...d.troncons.slice(i + 1)] };
}

/** Le plus grand détour parmi les tronçons nouveaux : souvent un point posé de l'autre côté d'un torrent ou d'une crête. */
export function grandDetour(avant: Dessin, apres: Dessin): { chemin: number; vol: number } | null {
  const connus = new Set(avant.troncons.map((t) => t.ligne));
  return apres.troncons.filter((t) => !t.droit && !connus.has(t.ligne))
    .map((t) => ({ chemin: longueur(t.ligne), vol: distance(t.ligne[0]!, t.ligne.at(-1)!) }))
    .filter(({ chemin, vol }) => chemin > 4 * vol + 2000)
    .sort((a, b) => b.chemin - a.chemin)[0] ?? null;
}

const retourne = (t: Troncon): Troncon => ({
  ligne: t.ligne.slice().reverse(), droit: t.droit,
  ...(t.profil?.length ? { profil: extraireProfil(t.profil, 0, t.profil.at(-1)!.d, true) } : {}),
});

/** Revenir par le même chemin. */
export const allerRetour = (d: Dessin): Dessin => ({
  points: [...d.points, ...d.points.slice(0, -1).reverse()],
  troncons: [...d.troncons, ...d.troncons.map(retourne).reverse()],
});

export const estFerme = (d: Dessin): boolean => d.points.length > 2 && distance(d.points[0]!, d.points.at(-1)!) < 5;

export function ligneDe(d: Dessin): Position[] {
  const l: Position[] = [];
  // Un par un : une longue ligne dépasse le nombre d'arguments permis à « push(...) ».
  for (const t of d.troncons) for (const p of l.length && distance(l.at(-1)!, t.ligne[0]!) < 0.5 ? t.ligne.slice(1) : t.ligne) l.push(p);
  return l;
}

export const horsChemin = (d: Dessin): number => d.troncons.reduce((s, t) => s + (t.droit ? longueur(t.ligne) : 0), 0);

export interface Variante {
  ligne: Position[];
  /** Partie du parcours d'origine qui est remplacée. */
  de: number;
  a: number;
}

/** Le parcours d'origine avec le dessin à la place de ce qu'il contourne ; rien tant que le dessin ne le rejoint pas. */
export function appliquerVariante(base: Position[], d: Dessin): Variante | null {
  const dessin = ligneDe(d);
  if (dessin.length < 2) return null;
  const [debut, fin] = [projeter(base, dessin[0]!), projeter(base, dessin.at(-1)!)];
  if (debut.ecart > SUR_PARCOURS_M || fin.ecart > SUR_PARCOURS_M || Math.abs(debut.d - fin.d) < 1) return null;
  // Dessinée dans l'autre sens que la marche : on la retourne.
  const [de, a, milieu] = debut.d < fin.d ? [debut.d, fin.d, dessin] : [fin.d, debut.d, dessin.slice().reverse()];
  const total = longueur(base);
  const ligne = [...(de > 1 ? extraire(base, 0, de) : []), ...milieu, ...(total - a > 1 ? extraire(base, a, total) : [])];
  return { ligne: ligne.filter((p, i) => !i || distance(ligne[i - 1]!, p) > 0.2), de, a };
}

export const versTrace = (nom: string, ligne: Position[], base?: Trace | null): Trace => ({
  nom, source: 'dessin', morceaux: [ligne], ...(base?.ref ? { ref: base.ref } : {}),
});
