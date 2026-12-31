// Position GPS et détection de sortie de tracé.
import type { Position } from '../types';
import { projeter } from './geo';

export interface Releve {
  position: Position;
  /** Rayon d'incertitude annoncé par le téléphone, en mètres. */
  precision: number;
  date: number;
  /** Heure de réception, à l'horloge du téléphone : sert à voir qu'une position vieillit. */
  recu: number;
  /** Altitude annoncée par le GPS et son incertitude, en mètres ; absentes si le téléphone ne les donne pas. */
  altitude?: number;
  precisionAlt?: number;
}

export type ErreurGps = 'refus' | 'signal' | 'absent';

/** Suit la position ; renvoie la fonction qui arrête le suivi. */
export function suivrePosition(surReleve: (r: Releve) => void, surErreur: (e: ErreurGps) => void): () => void {
  if (!('geolocation' in navigator)) {
    surErreur('absent');
    return () => {};
  }
  const veille = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) =>
      surReleve({ position: [coords.longitude, coords.latitude], precision: coords.accuracy, date: timestamp, recu: Date.now(),
        ...(coords.altitude == null ? {} : { altitude: coords.altitude }), ...(coords.altitudeAccuracy == null ? {} : { precisionAlt: coords.altitudeAccuracy }) }),
    // Un signal faible est passager : seul un refus est définitif.
    (e) => surErreur(e.code === 1 ? 'refus' : 'signal'),
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 30_000 },
  );
  return () => navigator.geolocation.clearWatch(veille);
}

/** Distance minimale entre la position et la polyligne du tracé, en mètres (turf, voir geo.ts). */
export const distanceAuTrace = (position: Position, ligne: Position[]): number => projeter(ligne, position).ecart;

/** Android compte l'altitude au-dessus d'une Terre lissée : en France, 45 à 55 m de trop, sans que ce soit une erreur. */
const DECALAGE_M = 55;
const TOLERANCE_M = 60;

/** L'altitude du GPS contredit celle de la carte à cet endroit, au-delà des erreurs ordinaires. */
export function altitudeDouteuse({ altitude, precisionAlt = 0 }: Pick<Releve, 'altitude' | 'precisionAlt'>, carte: number | null): boolean {
  if (altitude === undefined || carte === null) return false;
  const marge = Math.max(TOLERANCE_M, 2 * precisionAlt);
  return altitude < carte - marge || altitude > carte + marge + DECALAGE_M;
}

export interface EtatTrace {
  hors: boolean;
  /** Vrai une seule fois, au moment où l'on quitte le tracé. */
  alerte: boolean;
  seuil: number;
}

/**
 * Évite les fausses alertes (hystérésis) : le seuil ne descend jamais sous la précision du GPS, et il faut
 * deux relevés de suite pour déclarer une sortie, puis deux pour la lever. Une fonction : le seuil peut changer en marche.
 */
export function creerDetecteur(seuilM: number | (() => number), confirmations = 2): (ecart: number, precision: number) => EtatTrace {
  let hors = false;
  let suite = 0;
  return (ecart, precision) => {
    const seuil = Math.max(typeof seuilM === 'number' ? seuilM : seuilM(), precision);
    // Un relevé très imprécis ne prouve rien, dans un sens comme dans l'autre.
    if (precision > 100) return { hors, alerte: false, seuil };
    const contredit = hors ? ecart <= seuil : ecart > seuil;
    suite = contredit ? suite + 1 : 0;
    if (suite < confirmations) return { hors, alerte: false, seuil };
    hors = !hors;
    suite = 0;
    return { hors, alerte: hors, seuil };
  };
}
