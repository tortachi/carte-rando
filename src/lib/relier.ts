// Entre deux positions prises à l'arrêt, le GPS était éteint : on suppose que l'on a suivi le tracé.
import type { Position } from '../types';
import type { PointJournal } from './db';
import { aujourdHui } from './dates';
import { cumul, distance, echantillonner, extraire } from './geo';

export interface PointRelie extends PointJournal {
  /** Pas mesuré : placé sur le tracé, à une heure estimée. */
  deduit?: true;
}

/** Plus près, les deux points se suivent : c'est la trace elle-même. */
const TROU_M = 200;
/** Plus vite, on n'a pas marché : car, voiture, ou position fausse. */
const VITESSE_MAX_KMH = 8;
const PAS_M = 100;
/** D'un jour à l'autre, on suppose l'étape finie le soir ; au-delà, trop de choses ont pu se passer. */
const SOIR_MAX_M = 15_000;
const SOIR_KMH = 3;

/** La trace, ses trous comblés par le tracé quand c'est plausible ; les autres restent des trous. */
export function relier(points: PointJournal[], ligne: Position[]): PointRelie[] {
  const sortie: PointRelie[] = [];
  points.forEach((b, i) => {
    const a = points[i - 1];
    if (a?.d !== undefined && b.d !== undefined && distance(a.position, b.position) > TROU_M) {
      const metres = Math.abs(b.d - a.d);
      const heures = (b.date - a.date) / 3_600_000;
      const nuit = aujourdHui(new Date(a.date)) !== aujourdHui(new Date(b.date));
      if (heures > 0 && metres / 1000 / heures <= VITESSE_MAX_KMH && (!nuit || metres <= SOIR_MAX_M)) {
        const duree = nuit ? Math.min(b.date - a.date - 1, (metres / 1000 / SOIR_KMH) * 3_600_000) : b.date - a.date;
        const portion = echantillonner(extraire(ligne, Math.min(a.d, b.d), Math.max(a.d, b.d)), PAS_M);
        if (b.d < a.d) portion.reverse(); // demi-tour
        const faits = cumul(portion);
        const total = faits.at(-1)! || 1;
        portion.slice(1, -1).forEach((position, k) => {
          const part = faits[k + 1]! / total;
          sortie.push({ rando: b.rando, position, precision: b.precision, date: Math.round(a.date + part * duree), d: a.d! + part * (b.d! - a.d!), deduit: true });
        });
        // Le point d'arrivée ferme le trou : son heure de marche est, elle aussi, estimée.
        sortie.push(nuit ? b : { ...b, deduit: true });
        return;
      }
    }
    sortie.push(b);
  });
  return sortie;
}
