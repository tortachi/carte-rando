/** Position au format GeoJSON : [longitude, latitude]. */
export type Position = [number, number];

export interface PointProfil {
  /** Distance depuis le départ, en mètres. */
  d: number;
  alt: number | null;
}

export type TypePoi = 'refuge' | 'eau';

export interface Poi {
  id: string;
  nom: string;
  type: TypePoi;
  detail: string;
  position: Position;
  lien?: string;
}

export interface PoiSurTrace extends Poi {
  /** Distance le long du tracé, en mètres. */
  d: number;
  /** Distance entre le point et le tracé, en mètres. */
  ecart: number;
}

export interface Trace {
  nom: string;
  source: 'ign' | 'waymarked' | 'gpx';
  /** Portions continues, la plus longue en premier. */
  morceaux: Position[][];
  /** Altitudes du premier morceau, quand le fichier GPX les fournit. */
  altitudes?: (number | null)[] | undefined;
}

export interface Tuile {
  x: number;
  y: number;
  z: number;
}

export interface Randonnee {
  id: string;
  nom: string;
  creeLe: number;
  ligne: Position[];
  profil: PointProfil[];
  pois: PoiSurTrace[];
  /** Identifiants des refuges choisis pour dormir. */
  nuits: string[];
  /** Données qui n'ont pas pu être obtenues à la création. */
  manques: string[];
  /** Vrai quand toutes les cartes du parcours sont sur le téléphone. */
  cartes?: boolean;
}

export interface Reglages {
  /** Écart au tracé à partir duquel on alerte, en mètres. */
  seuilM: number;
  vitesseKmh: number;
  /** Dénivelé positif gravi en une heure, en mètres. */
  monteeMh: number;
  son: boolean;
  vibration: boolean;
}

export const REGLAGES_PAR_DEFAUT: Reglages = {
  seuilM: 30,
  vitesseKmh: 3,
  monteeMh: 400,
  son: true,
  vibration: true,
};
