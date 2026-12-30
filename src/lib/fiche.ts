// Résumé d'un long itinéraire, kilomètre par kilomètre : de quoi le découper et le comparer aux autres sans tout relire.
import type { PointProfil, Position, Reglages, Transport } from '../types';
import { sansTrain } from './desserte';
import { distance, longueur, positionA, projeter } from './geo';
import { freinage } from './temps';

export type EtatTente = 'permis' | 'libre' | 'verifier' | 'interdit';

/** Endroit où commencer ou finir une rando. */
export interface Acces {
  d: number;
  nom: string;
  type: 'train' | 'car' | 'bateau' | 'bout';
  /** Distance jusqu'au parcours, en mètres : à pied si elle est connue, sinon à vol d'oiseau. */
  ecart: number;
  position: Position;
}

/** Climat d'un endroit, mois par mois, ramené à l'altitude `alt`. */
export interface Climat {
  d: number;
  alt: number;
  tmin: number[];
  tmax: number[];
  /** Part des jours avec au moins 2 mm de pluie, en %. */
  pluie: number[];
  /** Part des jours où la neige couvre le sol, en %, tous les 500 m d'altitude à partir de 0. */
  neige: number[][];
}

export interface FicheItineraire {
  total: number;
  boucle: boolean;
  milieu: Position;
  /** Par kilomètre : altitude la plus haute, montée, descente. */
  km: [haut: number, plus: number, moins: number][];
  acces: Acces[];
  /** Une lettre par kilomètre : p(ermis), l(ibre), v(érifier), i(nterdit). */
  tente?: string;
  climat?: Climat[];
}

const KM = 1000;
/** Une gare plus loin que cela ne fait pas un bon départ. */
const MAX_ACCES_M = 7000;

/** Montée et descente de chaque kilomètre, avec le même filtre de bruit que partout ailleurs. */
export function parKilometre(profil: PointProfil[], total: number, seuil = 8): FicheItineraire['km'] {
  const km: FicheItineraire['km'] = Array.from({ length: Math.max(1, Math.ceil(total / KM)) }, () => [-Infinity, 0, 0]);
  let reference: number | null = null;
  for (const { d, alt } of profil) {
    if (alt === null) continue;
    const k = km[Math.min(km.length - 1, Math.floor(d / KM))]!;
    k[0] = Math.max(k[0], alt);
    reference ??= alt;
    if (Math.abs(alt - reference) < seuil) continue;
    if (alt > reference) k[1] += alt - reference;
    else k[2] += reference - alt;
    reference = alt;
  }
  let dernier = 0;
  return km.map(([h, p, m]) => {
    if (h > -Infinity) dernier = h;
    return [Math.round(dernier), Math.round(p), Math.round(m)];
  });
}

/** Les bouts du parcours, et les gares et cars d'où l'on peut le prendre en route. */
export function accesDe(ligne: Position[], total: number, transports: Transport[]): Acces[] {
  const boucle = distance(ligne[0]!, ligne.at(-1)!) < KM;
  const rang = { train: 0, bateau: 1, car: 2, bout: 3 };
  // En chemin, un embarcadère est surtout celui d'une excursion ou d'une île voisine : il ne ramène pas chez soi.
  const utiles = transports.filter((t) => !/touristique/i.test(t.nom) && !t.saisonnier && !sansTrain(t) && (t.type !== 'bateau' || t.depart || t.arrivee));
  const bout = (cle: 'depart' | 'arrivee', d: number, nom: string): Acces => {
    const pres = utiles
      .map((t) => ({ t, m: t[cle]?.pied ?? (Math.abs(t.d - d) < 1500 && t.ecart < 1000 ? t.ecart + Math.abs(t.d - d) : Infinity) }))
      .filter((x) => x.m <= MAX_ACCES_M)
      .sort((a, b) => rang[a.t.type] - rang[b.t.type] || a.m - b.m)[0];
    const position = positionA(ligne, d);
    return pres ? { d, nom: pres.t.nom, type: pres.t.type, ecart: Math.round(pres.m), position } : { d, nom, type: 'bout', ecart: 0, position };
  };
  const debut = bout('depart', 0, 'Départ');
  const fin = boucle ? { ...debut, d: total } : bout('arrivee', total, 'Arrivée');
  const chemin: Acces[] = [];
  for (const t of utiles.filter((x) => x.ecart <= 3000 && x.d > 2000 && x.d < total - 2000).sort((a, b) => rang[a.type] - rang[b.type] || a.ecart - b.ecart)) {
    // Un seul accès par endroit, le meilleur.
    if (!chemin.some((a) => Math.abs(a.d - t.d) < 3000)) chemin.push({ d: Math.round(t.d), nom: t.nom, type: t.type, ecart: Math.round(t.ecart), position: positionA(ligne, t.d) });
  }
  return [debut, ...chemin.sort((a, b) => a.d - b.d), fin];
}

export function creerFiche(ligne: Position[], profil: PointProfil[], transports: Transport[]): FicheItineraire {
  const total = longueur(ligne);
  return {
    total: Math.round(total), boucle: distance(ligne[0]!, ligne.at(-1)!) < KM, milieu: positionA(ligne, total / 2),
    km: parKilometre(profil, total), acces: accesDe(ligne, total, transports),
  };
}

/** Heures de marche cumulées à chaque kilomètre. */
export function heuresCumulees(f: FicheItineraire, r: Pick<Reglages, 'vitesseKmh' | 'monteeMh'>): number[] {
  const h = [0];
  f.km.forEach(([, plus, moins], i) => {
    const metres = Math.min(KM, f.total - i * KM);
    h.push(h[i]! + metres / 1000 / r.vitesseKmh + plus / r.monteeMh + freinage(metres, moins, r));
  });
  return h;
}

export const heuresEntre = (cumul: number[], de: number, a: number): number => {
  const a1 = (d: number) => {
    const i = Math.min(cumul.length - 2, Math.floor(d / KM));
    return cumul[i]! + (cumul[i + 1]! - cumul[i]!) * Math.min(1, (d - i * KM) / KM);
  };
  return a1(a) - a1(de);
};

/** Où se trouve un accès sur le tracé relu aujourd'hui : il a pu changer un peu depuis la fiche. */
export function resituer(ligne: Position[], total: number, f: Pick<FicheItineraire, 'total'>, a: Pick<Acces, 'd' | 'position'>): number {
  if (a.d <= 0) return 0;
  if (a.d >= f.total - 1) return total;
  const attendu = (a.d / f.total) * total;
  const { d, ecart } = projeter(ligne, a.position);
  // Une boucle repasse parfois près d'elle-même : loin de l'endroit attendu, c'est l'autre passage.
  return ecart < 200 && Math.abs(d - attendu) < Math.max(3000, total * 0.05) ? d : attendu;
}
