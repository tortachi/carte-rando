// Aller-retour, boucle : le parcours repasse au même endroit, un refuge ou une source y compte à chaque passage.
import type { Position } from '../types';
import { distance, echantillonner, longueur, positionA } from './geo';

/** Chemin à faire entre deux passages : en dessous, c'est un lacet ou un crochet, pas un retour. */
const ENTRE_M = 1000;
/** « Même endroit » : le retour prend parfois l'autre bord de la route. */
const MEME_ENDROIT_M = 60;
const PAS_M = 50;
const NOM = / · \d+e passage$/;

interface Situe {
  id: string;
  nom: string;
  position: Position;
  d: number;
  ecart: number;
}

/** « 1234~2 » → « 1234 » : le lieu, quel que soit le passage. */
export const idLieu = (id: string): string => id.replace(/~\d+$/, '');
export const estRetour = (x: { id: string }): boolean => /~\d+$/.test(x.id);
export const nomLieu = (nom: string): string => nom.replace(NOM, '');

/** Cherche les autres passages du tracé là où il passe à la distance `d`. */
function creerRepasse(ligne: Position[]): (d: number) => number[] {
  const points = echantillonner(ligne, PAS_M);
  // La distance le long du tracé, pas celle des cordes entre les points : elles coupent les virages.
  const total = longueur(ligne);
  const dist = points.map((_, i) => Math.min(i * PAS_M, total));
  const pasLat = MEME_ENDROIT_M / 111_195;
  const pasLon = pasLat / Math.cos((ligne[0]![1] * Math.PI) / 180) * 1.2;
  const indice = ([x, y]: Position): [number, number] => [Math.floor(x / pasLon), Math.floor(y / pasLat)];
  const cases = new Map<string, number[]>();
  points.forEach((p, i) => {
    const cle = indice(p).join('/');
    const la = cases.get(cle);
    if (la) la.push(i);
    else cases.set(cle, [i]);
  });
  return (d) => {
    const ici = positionA(ligne, Math.min(d, total));
    const [i, j] = indice(ici);
    const pres: { d: number; m: number }[] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const k of cases.get(`${i + a}/${j + b}`) ?? []) {
        const m = distance(points[k]!, ici);
        if (m < MEME_ENDROIT_M && Math.abs(dist[k]! - d) > ENTRE_M) pres.push({ d: dist[k]!, m });
      }
    }
    const gardes: number[] = [];
    for (const x of pres.sort((a, b) => a.m - b.m)) if (gardes.every((g) => Math.abs(g - x.d) > ENTRE_M)) gardes.push(x.d);
    return gardes.sort((a, b) => a - b);
  };
}

/**
 * Ajoute à la liste les autres passages de chaque lieu, qui garde son identifiant et sa distance ; triée dans l'ordre de marche.
 * `nommer` : « · 2e passage » dans le nom, là où l'on choisit entre les deux. Peut être refait sur une liste déjà complétée.
 */
export function avecPassages<T extends Situe>(ligne: Position[], liste: T[], { nommer = false, concerne = () => true }: { nommer?: boolean; concerne?: (x: T) => boolean } = {}): T[] {
  if (ligne.length < 2) return liste;
  const repasse = creerRepasse(ligne);
  return liste.filter((x) => !estRetour(x)).flatMap((x) => {
    const base = nommer ? { ...x, nom: nomLieu(x.nom) } : x;
    const autres = concerne(x) ? repasse(x.d) : [];
    if (!autres.length) return [base];
    return [base, ...autres.map((d, i) => ({ ...base, id: `${x.id}~${i + 2}`, d }))]
      .sort((a, b) => a.d - b.d)
      .map((p, i) => (nommer && i > 0 ? { ...p, nom: `${p.nom} · ${i + 1}e passage` } : p));
  }).sort((a, b) => a.d - b.d);
}
