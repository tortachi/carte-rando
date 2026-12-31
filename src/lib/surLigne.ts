// Quels chemins d'une base de données le parcours suit-il ? Comparaison du tracé et de leurs lignes, par écart et par direction.
import type { Position } from '../types';
import { distance, echantillonner, longueur } from './geo';
import { degresLat, degresLon } from './sources/bdtopo';

export const PAS_M = 10;
/** Les deux tracés d'un même sentier s'écartent parfois autant, surtout dans les lacets. */
export const ECART_M = 25;
/** Au-delà de cet angle, le sentier croise le parcours : ce n'est pas lui qu'on suit. */
const ANGLE = 45;
/** Trou laissé par un lacet dessiné autrement : le même passage continue. */
const TROU_M = 100;

export interface Voie<T> { points: Position[]; valeur: T }
interface Segment<T> { a: Position; b: Position; valeur: T }

const cap = (a: Position, b: Position): number => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
/** Écart entre deux directions, sans tenir compte du sens de marche : 0 à 90°. */
const angle = (x: number, y: number): number => {
  const e = Math.abs(x - y) % 180;
  return e > 90 ? 180 - e : e;
};

/** Écart d'un point à un segment, sur un plan local : assez exact à cette échelle, et bien plus rapide que la sphère. */
function ecartA(p: Position, { a, b }: { a: Position; b: Position }): number {
  const parLon = 111_195 * Math.cos((p[1] * Math.PI) / 180);
  const [ax, ay] = [(a[0] - p[0]) * parLon, (a[1] - p[1]) * 111_195];
  const [vx, vy] = [(b[0] - a[0]) * parLon, (b[1] - a[1]) * 111_195];
  const t = Math.min(1, Math.max(0, -(ax * vx + ay * vy) / (vx * vx + vy * vy)));
  return Math.hypot(ax + t * vx, ay + t * vy);
}

/** Tous les 10 m du parcours, dit quelles voies il suit, la plus proche d'abord ; `pas` : mètres depuis le point précédent. */
export function suivreVoies<T>(ligne: Position[], voies: Voie<T>[], visiter: (d: number, pas: number, valeurs: T[]) => void, ecartM = ECART_M): void {
  const total = longueur(ligne);
  const [pasLon, pasLat] = [degresLon(100, ligne[0]![1]), degresLat(100)];
  const grille = new Map<string, Segment<T>[]>();
  for (const { points, valeur } of voies) {
    for (let i = 1; i < points.length; i++) {
      if (distance(points[i - 1]!, points[i]!) === 0) continue;
      const s = { a: points[i - 1]!, b: points[i]!, valeur };
      const cases = new Set(echantillonner([s.a, s.b], 50).map(([x, y]) => `${Math.floor(x / pasLon)}/${Math.floor(y / pasLat)}`));
      for (const c of cases) {
        const l = grille.get(c);
        if (l) l.push(s);
        else grille.set(c, [s]);
      }
    }
  }
  const points = echantillonner(ligne, PAS_M);
  const pas = total / Math.max(1, points.length - 1);
  let cumul = 0;
  points.forEach((p, i) => {
    if (i) cumul = Math.min(total, cumul + distance(points[i - 1]!, p));
    const sens = cap(points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!);
    const [x, y] = [Math.floor(p[0] / pasLon), Math.floor(p[1] / pasLat)];
    const pres = new Map<Segment<T>, number>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of grille.get(`${x + a}/${y + b}`) ?? []) {
      if (pres.has(s)) continue;
      const ecart = ecartA(p, s);
      if (ecart <= ecartM && angle(sens, cap(s.a, s.b)) <= ANGLE) pres.set(s, ecart);
    }
    visiter(cumul, i ? pas : 0, [...pres].sort((a, b) => a[1] - b[1]).map(([s]) => s.valeur));
  });
}

/** Réunit des points successifs en passages, un par clé. */
export function creerPassages<P extends { de: number; a: number }>(): { noter: (cle: string, d: number, creer: (d: number) => P) => void; passages: P[] } {
  const passages: P[] = [];
  const ouverts = new Map<string, P>();
  return {
    passages,
    noter: (cle, d, creer) => {
      const en = ouverts.get(cle);
      if (en && d - en.a <= TROU_M) {
        en.a = d;
        return;
      }
      const neuf = creer(d);
      ouverts.set(cle, neuf);
      passages.push(neuf);
    },
  };
}
