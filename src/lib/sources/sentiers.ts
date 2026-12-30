// Difficulté des sentiers, câbles, échelles et gués d'OpenStreetMap (ODbL), remis sur le parcours.
import type { Delicat, Difficulte, Position } from '../../types';
import { distance, echantillonner, longueur, positionA } from '../geo';
import { creerProche, degresLat, degresLon } from './bdtopo';
import { interrogerOverpass, type Element } from './overpass';

const PAS_M = 10;
/** Les deux tracés d'un même sentier s'écartent parfois autant, surtout dans les lacets. */
const ECART_M = 25;
/** Au-delà de cet angle, le sentier croise le parcours : ce n'est pas lui qu'on suit. */
const ANGLE = 45;
/** Trou laissé par un lacet dessiné autrement : le même passage continue. */
const TROU_M = 100;
const MIN_M: Record<Delicat['type'], number> = { sentier: 80, flou: 150, via: 20, cable: 0, echelle: 0, gue: 0 };

const NIVEAU: Record<string, number> = {
  strolling: 1, hiking: 1, mountain_hiking: 2, demanding_mountain_hiking: 3, alpine_hiking: 4, demanding_alpine_hiking: 5, difficult_alpine_hiking: 6,
};
const oui = (v: string | undefined): boolean => v !== undefined && v !== 'no';

export const criteresSentiers = (cadre: string): string[] => [
  ...['sac_scale', 'ladder', 'rungs', 'safety_rope', 'assisted_trail', 'via_ferrata_scale', 'ford'].map((cle) => `way[highway][${cle}](${cadre});`),
  `way[highway~"^(via_ferrata|ladder)$"](${cadre});`,
  `way[highway][trail_visibility~"^(bad|horrible|no)$"](${cadre});`,
  `node[ford](${cadre});`,
];

/** Plusieurs valeurs possibles, « hiking;mountain_hiking » : la plus difficile. */
export const niveauDe = (t: Record<string, string>): number => Math.max(0, ...(t.sac_scale ?? '').split(';').map((v) => NIVEAU[v.trim()] ?? 0));

export function typesDe(t: Record<string, string>): Delicat['type'][] {
  return [
    ...(t.highway === 'via_ferrata' ? ['via' as const] : oui(t.safety_rope) || oui(t.assisted_trail) || oui(t.via_ferrata_scale) ? ['cable' as const] : []),
    ...(t.highway === 'ladder' || oui(t.ladder) || oui(t.rungs) ? ['echelle' as const] : []),
    ...(oui(t.ford) ? ['gue' as const] : []),
    ...(/^(bad|horrible|no)$/.test(t.trail_visibility ?? '') ? ['flou' as const] : []),
  ];
}

interface Segment { a: Position; b: Position; niveau: number; types: Delicat['type'][] }

const cap = (a: Position, b: Position): number => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
/** Écart entre deux directions, sans tenir compte du sens de marche : 0 à 90°. */
const angle = (x: number, y: number): number => {
  const e = Math.abs(x - y) % 180;
  return e > 90 ? 180 - e : e;
};

/** Écart d'un point à un segment, sur un plan local : assez exact à cette échelle, et bien plus rapide que la sphère. */
function ecartA(p: Position, { a, b }: Pick<Segment, 'a' | 'b'>): number {
  const parLon = 111_195 * Math.cos((p[1] * Math.PI) / 180);
  const [ax, ay] = [(a[0] - p[0]) * parLon, (a[1] - p[1]) * 111_195];
  const [vx, vy] = [(b[0] - a[0]) * parLon, (b[1] - a[1]) * 111_195];
  const t = Math.min(1, Math.max(0, -(ax * vx + ay * vy) / (vx * vx + vy * vy)));
  return Math.hypot(ax + t * vx, ay + t * vy);
}

export function trierSentiers(elements: Element[], ligne: Position[]): Difficulte {
  const total = longueur(ligne);
  const [pasLon, pasLat] = [degresLon(100, ligne[0]![1]), degresLat(100)];
  const grille = new Map<string, Segment[]>();
  for (const e of elements) {
    const t = e.tags ?? {};
    const [niveau, types] = [niveauDe(t), typesDe(t)];
    if (!e.geometry || (!niveau && !types.length)) continue;
    const points = e.geometry.flatMap((p): Position[] => (p ? [[p.lon, p.lat]] : []));
    for (let i = 1; i < points.length; i++) {
      if (distance(points[i - 1]!, points[i]!) === 0) continue;
      const s: Segment = { a: points[i - 1]!, b: points[i]!, niveau, types };
      const cases = new Set(echantillonner([s.a, s.b], 50).map(([x, y]) => `${Math.floor(x / pasLon)}/${Math.floor(y / pasLat)}`));
      for (const c of cases) {
        const l = grille.get(c);
        if (l) l.push(s);
        else grille.set(c, [s]);
      }
    }
  }

  const metres = [0, 0, 0, 0, 0, 0];
  const passages: Delicat[] = [];
  const ouverts = new Map<string, Delicat>();
  const noter = (type: Delicat['type'], niveau: number, d: number) => {
    const cle = `${type}${niveau}`;
    const en = ouverts.get(cle);
    if (en && d - en.a <= TROU_M) en.a = d;
    else {
      const neuf: Delicat = { type, de: d, a: d, position: positionA(ligne, d), ...(niveau ? { niveau } : {}) };
      ouverts.set(cle, neuf);
      passages.push(neuf);
    }
  };
  const points = echantillonner(ligne, PAS_M);
  const pas = total / Math.max(1, points.length - 1);
  let cumul = 0;
  points.forEach((p, i) => {
    if (i) cumul = Math.min(total, cumul + distance(points[i - 1]!, p));
    const sens = cap(points[Math.max(0, i - 1)]!, points[Math.min(points.length - 1, i + 1)]!);
    const [x, y] = [Math.floor(p[0] / pasLon), Math.floor(p[1] / pasLat)];
    const pres = new Map<Segment, number>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const s of grille.get(`${x + a}/${y + b}`) ?? []) {
      if (pres.has(s) ) continue;
      const ecart = ecartA(p, s);
      if (ecart <= ECART_M && angle(sens, cap(s.a, s.b)) <= ANGLE) pres.set(s, ecart);
    }
    const tries = [...pres].sort((a, b) => a[1] - b[1]).map(([s]) => s);
    // Un seul sentier est suivi : le plus proche qui dise sa difficulté.
    const niveau = tries.find((s) => s.niveau)?.niveau ?? 0;
    if (niveau) metres[niveau - 1]! += i ? pas : 0;
    if (niveau >= 3) noter('sentier', niveau, cumul);
    // Un équipement compte dès qu'il est là, même si un autre sentier passe plus près.
    for (const type of new Set(tries.flatMap((s) => s.types))) noter(type, 0, cumul);
  });

  // Gués dessinés d'un simple point.
  const proche = creerProche(ligne, ECART_M);
  for (const e of elements) {
    if (e.type !== 'node' || !oui(e.tags?.ford) || e.lat === undefined || e.lon === undefined) continue;
    const ici = proche([e.lon, e.lat]);
    if (ici && !passages.some((p) => p.type === 'gue' && Math.abs(p.de - ici.d) < 50)) passages.push({ type: 'gue', de: ici.d, a: ici.d, position: [e.lon, e.lat] });
  }
  return {
    passages: passages.filter((p) => p.a - p.de >= MIN_M[p.type]).map((p) => ({ ...p, de: Math.round(p.de), a: Math.round(p.a) })).sort((a, b) => a.de - b.de),
    metres: metres.map(Math.round),
  };
}

export const difficulteLeLong = async (ligne: Position[]): Promise<Difficulte> =>
  trierSentiers(await interrogerOverpass(ligne, 50, criteresSentiers, undefined, 'geom'), ligne);
