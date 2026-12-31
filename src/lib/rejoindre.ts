// Hors du tracé : le rejoindre par les sentiers, calculé sur le téléphone, sans réseau mobile.
import type { PointProfil, Position, Reglages } from '../types';
import { cumul, distance, projeter, situer } from './geo';
import { assemblerReseau, decrire, parcourir, type Troncon } from './sources/boucles';
import { creerProche } from './sources/bdtopo';
import { tempsRestant } from './temps';

export interface Retour {
  ligne: Position[];
  metres: number;
  plus: number;
  moins: number;
  /** Heures de marche jusqu'au tracé, sans les pauses. */
  heures: number;
  /** Où l'on retrouve le tracé, en mètres depuis le départ. */
  d: number;
  /** Heures jusqu'au but en passant par là ; null si le but est déjà derrière. */
  jusquAuBut: number | null;
  /** De la position au sentier le plus proche, à vol d'oiseau. */
  approche: number;
  /** Part sur une route, de 0 à 1. */
  route: number;
}

type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh'>;

/** Au-delà, aller au sentier serait déjà du hors-piste. */
const APPROCHE_M = 300;
/** Un carrefour à moins que cela du tracé est dessus : le GPX et l'IGN ne passent pas au même mètre. */
const SUR_TRACE_M = 40;
const MAX_HEURES = 8;
/** Le plus proche peut être un bout de chemin isolé : on en essaie quelques-uns. */
const ESSAIS = 6;
/** Deux solutions qui rejoignent presque au même endroit n'en font qu'une. */
const AUTRE_ENDROIT_M = 500;
const GAIN_H = 0.15;

/** Coupe un tronçon au point le plus proche de `p` ; null au-delà de `APPROCHE_M`. */
function couper(t: Troncon, p: Position): { ecart: number; morceaux: Troncon[]; point: Position } | null {
  const marge = 0.01; // un degré de longitude vaut au moins 60 km ici : 600 m, assez pour écarter vite
  if (!t.points.some((x) => Math.abs(x[0] - p[0]) < marge && Math.abs(x[1] - p[1]) < marge)) return null;
  const { ecart, d } = projeter(t.points, p);
  if (ecart > APPROCHE_M) return null;
  const c = cumul(t.points);
  const i = Math.max(1, c.findIndex((x) => x >= d));
  const part = c[i]! > c[i - 1]! ? (d - c[i - 1]!) / (c[i]! - c[i - 1]!) : 0;
  const [a, b] = [t.points[i - 1]!, t.points[i]!];
  const [za, zb] = [t.altitudes[i - 1]!, t.altitudes[i]!];
  const arrondi = (x: number) => Number(x.toFixed(6));
  const point: Position = [arrondi(a[0] + part * (b[0] - a[0])), arrondi(a[1] + part * (b[1] - a[1]))];
  const alt = za === null || zb === null ? null : za + part * (zb - za);
  const avant = { ...t, points: [...t.points.slice(0, i), point], altitudes: [...t.altitudes.slice(0, i), alt] };
  const apres = { ...t, points: [point, ...t.points.slice(i)], altitudes: [alt, ...t.altitudes.slice(i)] };
  return { ecart, point, morceaux: [avant, apres].filter((m) => m.points.some((x) => distance(x, point) > 0.5)) };
}

/**
 * Le retour le plus rapide au tracé, puis, s'il est différent, celui qui fait arriver le plus tôt au but.
 * Vide : aucun sentier connu n'y mène d'ici.
 */
export function rejoindre(
  troncons: Troncon[], ligne: Position[], profil: PointProfil[], position: Position, avant: number, but: number, allure: Allure,
): Retour[] {
  const coupes = troncons.map((t, i) => ({ i, c: couper(t, position) })).filter((x) => x.c !== null).sort((x, y) => x.c!.ecart - y.c!.ecart).slice(0, ESSAIS);
  if (!coupes.length) return [];
  const proche = creerProche(ligne, SUR_TRACE_M);
  const distances = cumul(ligne);
  for (const { i, c } of coupes) {
    const reseau = assemblerReseau([...troncons.slice(0, i), ...troncons.slice(i + 1), ...c!.morceaux]);
    const depart = reseau.noeuds.findIndex((n) => n[0] === c!.point[0] && n[1] === c!.point[1]);
    if (depart < 0) continue;
    const trajets = parcourir(reseau, depart, allure, MAX_HEURES);
    const arrivees = reseau.noeuds.flatMap((n, k) => {
      if (trajets.cout[k] === Infinity || !proche(n)) return [];
      const { d } = situer(ligne, distances, n, avant);
      const reste = d <= but ? tempsRestant(profil, d, but, allure).heures : null;
      return [{ k, d, cout: trajets.cout[k]!, total: reste === null ? Infinity : trajets.heures[k]! + reste, reste }];
    });
    if (!arrivees.length) continue;
    const marche = c!.ecart / 1000 / allure.vitesseKmh;
    const decrit = ({ k, d, reste }: (typeof arrivees)[number]): Retour => {
      const suite = trajets.vers(k)!;
      if (!suite.length) return { ligne: [position, c!.point], metres: c!.ecart, plus: 0, moins: 0, heures: marche, d, jusquAuBut: reste === null ? null : marche + reste, approche: c!.ecart, route: 0 };
      const b = decrire(reseau, depart, suite, allure);
      const alts = b.altitudes.filter((x) => x !== null);
      const moins = alts.length > 1 ? Math.max(0, Math.round(b.plus - (alts.at(-1)! - alts[0]!))) : 0;
      return { ligne: [position, ...b.ligne], metres: b.metres + c!.ecart, plus: b.plus, moins, heures: b.heures + marche, d, jusquAuBut: reste === null ? null : b.heures + marche + reste, approche: c!.ecart, route: 1 - b.sentiers };
    };
    const vite = arrivees.reduce((m, x) => (x.cout < m.cout ? x : m));
    const loin = arrivees.reduce((m, x) => (x.total < m.total ? x : m));
    const autre = loin.total < Infinity && Math.abs(loin.d - vite.d) > AUTRE_ENDROIT_M && loin.total < vite.total - GAIN_H;
    return [decrit(vite), ...(autre ? [decrit(loin)] : [])];
  }
  return [];
}

/** Ce qu'il reste jusqu'au bout du retour choisi ; null si l'on s'en est écarté. */
export function resteARejoindre(ligne: Position[], p: Position, precision: number): number | null {
  const { ecart, d } = projeter(ligne, p);
  return ecart > Math.max(40, precision) ? null : cumul(ligne).at(-1)! - d;
}
