// Long itinéraire marché en plusieurs fois : ce qui est fait, d'après les traces ou dit à la main, et par où reprendre.
import type { Position } from '../types';
import type { PointJournal } from './db';
import { resituer } from './fiche';
import { distance, echantillonner, positionA } from './geo';
import { chaine, essayer, invalide, liste, nombre, objet, option, position } from './partage';
import { degresLat, degresLon } from './sources/bdtopo';

/** Du mètre… au mètre…, depuis le début de l'itinéraire. */
export type Morceau = [de: number, a: number];

export interface GrSuivi {
  /** Identifiant de la relation ou de l'objet chez son producteur. */
  id: string;
  source: 'ign' | 'waymarked';
  nom: string;
  total: number;
  /** Tracé allégé : un point tous les 200 m, assez pour y reconnaître une trace sans réseau. */
  ligne: Position[];
  fait: Morceau[];
  /** Endroit de l'itinéraire où la dernière trace s'est arrêtée. */
  dernier?: number;
  /** Date du dernier point de trace déjà compté. */
  vuLe: number;
}

/** Un itinéraire plus court se marche d'une traite. */
export const LONG_M = 40_000;
const PAS_M = 200;
/** La trace GPS et le tracé officiel s'écartent parfois, surtout en forêt et dans les lacets. */
const ECART_M = 150;
/** Trou d'une trace : GPS coupé un moment, variante courte. */
const TROU_M = 600;
/** Plus court, la trace n'a fait que croiser l'itinéraire. */
const MIN_M = 500;

export function unir(morceaux: Morceau[], trou = 100): Morceau[] {
  const sortie: Morceau[] = [];
  for (const [de, a] of morceaux.filter((m) => m[1] > m[0]).sort((x, y) => x[0] - y[0])) {
    const avant = sortie.at(-1);
    if (avant && de - avant[1] <= trou) avant[1] = Math.max(avant[1], a);
    else sortie.push([de, a]);
  }
  return sortie;
}

export const metresFaits = (fait: Morceau[]): number => fait.reduce((s, [de, a]) => s + a - de, 0);

/** Ce qui n'est pas encore marché ; quelques centaines de mètres oubliées ne comptent pas. */
export function reste({ fait, total }: Pick<GrSuivi, 'fait' | 'total'>): Morceau[] {
  const bords = [0, ...unir(fait).flat(), total];
  const sortie: Morceau[] = [];
  for (let i = 0; i < bords.length; i += 2) if (bords[i + 1]! - bords[i]! >= MIN_M) sortie.push([bords[i]!, bords[i + 1]!]);
  return sortie;
}

/** Par où reprendre : là où la dernière trace s'est arrêtée, dans le sens où l'on marchait ; sinon, le premier morceau qui manque. */
export function suite(s: Pick<GrSuivi, 'fait' | 'total' | 'dernier'>): { de: number; a: number; inverse: boolean } | null {
  const manque = reste(s);
  if (!manque.length) return null;
  const { dernier } = s;
  const ici = dernier === undefined ? undefined : unir(s.fait).find(([de, a]) => dernier >= de - PAS_M && dernier <= a + PAS_M);
  if (ici && dernier !== undefined) {
    const apres = manque.find((m) => Math.abs(m[0] - ici[1]) < MIN_M);
    const avant = manque.find((m) => Math.abs(m[1] - ici[0]) < MIN_M);
    // Arrêté plus près du début du morceau marché que de sa fin : on remontait l'itinéraire.
    const remontait = dernier - ici[0] < ici[1] - dernier;
    if (remontait && avant) return { de: avant[0], a: avant[1], inverse: true };
    if (apres) return { de: apres[0], a: apres[1], inverse: false };
  }
  return { de: manque[0]![0], a: manque[0]![1], inverse: false };
}

/** Morceaux de l'itinéraire où passe une trace. */
export function couvrir(ligne: Position[], total: number, trace: Position[]): { fait: Morceau[]; dernier?: number } {
  if (!trace.length) return { fait: [] };
  const [pasLon, pasLat] = [degresLon(ECART_M, ligne[0]![1]), degresLat(ECART_M)];
  const grille = new Map<string, Position[]>();
  const poser = (p: Position) => {
    const cle = `${Math.floor(p[0] / pasLon)}/${Math.floor(p[1] / pasLat)}`;
    const l = grille.get(cle);
    if (!l) grille.set(cle, [p]);
    // Une case pleine de points voisins n'apprend rien de plus.
    else if (l.every((q) => distance(p, q) > 40)) l.push(p);
  };
  trace.forEach((p, i) => {
    poser(p);
    const avant = trace[i - 1];
    const saut = avant ? distance(avant, p) : 0;
    if (avant && saut > 80 && saut < TROU_M) echantillonner([avant, p], 80).forEach(poser);
  });
  const points = echantillonner(ligne, PAS_M);
  const pas = total / Math.max(1, points.length - 1);
  const pres = points.map((p) => {
    // Une case fait au moins la distance cherchée, sauf bien plus au nord que le départ : deux cases de marge en largeur.
    const [x, y] = [Math.floor(p[0] / pasLon), Math.floor(p[1] / pasLat)];
    for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) if (grille.get(`${x + a}/${y + b}`)?.some((q) => distance(p, q) <= ECART_M)) return true;
    return false;
  });
  const morceaux: Morceau[] = [];
  pres.forEach((oui, i) => {
    if (oui && i && pres[i - 1]) morceaux.push([(i - 1) * pas, i * pas]);
  });
  const fait = unir(morceaux, TROU_M).filter(([de, a]) => a - de >= MIN_M);
  const fin = trace.at(-1)!;
  // Le dernier point de la trace, s'il est encore sur l'itinéraire.
  let dernier: number | undefined;
  let mini = 3 * ECART_M;
  points.forEach((p, i) => {
    const m = distance(p, fin);
    if (m < mini) [mini, dernier] = [m, i * pas];
  });
  return { fait, ...(dernier === undefined ? {} : { dernier }) };
}

/** Ajoute les traces, de la plus ancienne à la plus récente ; ce qui était fait le reste, même si la rando a été retirée depuis. */
export function compter(s: GrSuivi, journaux: PointJournal[][]): GrSuivi {
  let { fait, dernier, vuLe } = s;
  for (const j of journaux.filter((x) => x.length).sort((a, b) => a.at(-1)!.date - b.at(-1)!.date)) {
    const c = couvrir(s.ligne, s.total, j.map((p) => p.position));
    vuLe = Math.max(vuLe, j.at(-1)!.date);
    if (!c.fait.length) continue;
    fait = unir([...fait, ...c.fait]);
    dernier = c.dernier ?? dernier;
  }
  return { ...s, fait, vuLe, ...(dernier === undefined ? {} : { dernier }) };
}

/** Restaurer ajoute ce qui manque : les GR absents, et les morceaux marchés avec un autre téléphone. */
export function reunirGr(ici: GrSuivi[], ajoutes: GrSuivi[]): GrSuivi[] {
  const l = new Map(ici.map((s) => [s.id, s]));
  for (const s of ajoutes) {
    const connu = l.get(s.id);
    l.set(s.id, connu ? { ...connu, fait: unir([...connu.fait, ...ouvrirSuivi(s, s, connu.ligne, connu.total).fait]) } : s);
  }
  return [...l.values()];
}

const alleger = (ligne: Position[]): Position[] => echantillonner(ligne, PAS_M).map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]);

/** L'itinéraire tel qu'il est tracé aujourd'hui ; ce qui était fait est remis à sa place, même si le tracé a changé de longueur. */
export function ouvrirSuivi(ancien: GrSuivi | undefined, r: Pick<GrSuivi, 'id' | 'source' | 'nom'>, ligne: Position[], total: number): GrSuivi {
  const neuf: GrSuivi = { id: r.id, source: r.source, nom: r.nom, total, ligne: alleger(ligne), fait: [], vuLe: 0 };
  if (!ancien) return neuf;
  const placer = (d: number) => {
    const rapport = d / ancien.total;
    const n = ancien.ligne.length - 1;
    const position = ancien.ligne[Math.round(rapport * n)] ?? positionA(ancien.ligne, d);
    // Même longueur : même tracé, rien à chercher.
    return Math.abs(ancien.total - total) < 50 ? Math.min(d, total) : resituer(ligne, total, ancien, { d, position });
  };
  const fait = unir(ancien.fait.map(([de, a]): Morceau => [placer(de), placer(a)]));
  return { ...neuf, fait, vuLe: ancien.vuLe, ...(ancien.dernier === undefined ? {} : { dernier: placer(ancien.dernier) }) };
}

export const direAvancement = (s: Pick<GrSuivi, 'fait' | 'total'>): string => {
  const fait = metresFaits(s.fait);
  const km = (m: number) => Math.round(m / 1000).toLocaleString('fr-FR');
  return reste(s).length === 0 ? `terminé, ${km(s.total)} km` : `${km(fait)} km sur ${km(s.total)} (${Math.floor((100 * fait) / s.total)} %)`;
};

/** Relit la liste gardée ou sauvegardée ; un itinéraire abîmé est laissé de côté. */
export function lireMesGr(v: unknown): GrSuivi[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): GrSuivi[] => {
    const lu = essayer((): GrSuivi => {
      const s = objet(x);
      const ligne = liste(s.ligne).map(position);
      const total = nombre(s.total);
      if (ligne.length < 2 || !(total > 0) || !/^[\w-]{1,60}$/.test(chaine(s.id))) invalide();
      const fait = liste(s.fait).map((m): Morceau => {
        const [de, a] = liste(m, 2);
        return [Math.max(0, nombre(de)), Math.min(total, nombre(a))];
      });
      return { id: s.id as string, source: s.source === 'ign' ? 'ign' : 'waymarked', nom: chaine(s.nom), total, ligne, fait: unir(fait), vuLe: nombre(s.vuLe), ...option('dernier', s.dernier, nombre) };
    });
    return lu ? [lu] : [];
  });
}
