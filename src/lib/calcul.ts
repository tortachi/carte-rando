// Confie les calculs lourds à un worker ; la page les fait elle-même s'il ne se charge pas.
import type { Lieu, Position, Sortie } from '../types';
import { lieuxLeLong } from './sources/lieux';
import { sortiesLeLong } from './sources/sorties';

function confier<T>(tache: 'lieux' | 'sorties', ligne: Position[], secours: () => Promise<T>): Promise<T> {
  if (typeof Worker === 'undefined') return secours();
  return new Promise((ok, ko) => {
    const w = new Worker(new URL('./calcul.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<{ resultat?: T; erreur?: string }>) => {
      w.terminate();
      if (data.erreur === undefined) ok(data.resultat as T);
      else ko(new Error(data.erreur));
    };
    w.onerror = () => {
      w.terminate();
      secours().then(ok, ko);
    };
    w.postMessage({ tache, ligne });
  });
}

export const calculerLieux = (ligne: Position[]): Promise<Lieu[]> => confier('lieux', ligne, () => lieuxLeLong(ligne));
export const calculerSorties = (ligne: Position[]): Promise<Sortie[]> => confier('sorties', ligne, () => sortiesLeLong(ligne));
