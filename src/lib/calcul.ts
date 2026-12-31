// Confie les calculs lourds à un worker ; la page les fait elle-même s'il ne se charge pas.
import type { Lieu, Position, Sommet, Sortie, Transport, Voirie, Zone } from '../types';
import type { SentiersGardes } from './reseau';
import { estivesLeLong, type Passage } from './sources/estives';
import { lieuxLeLong } from './sources/lieux';
import { sommetsAutour } from './sources/sommets';
import { sortiesLeLong } from './sources/sorties';
import { garesLeLong } from './sources/transports';
import { voirieLeLong } from './sources/voirie';
import { zonesLeLong } from './sources/zones';

function confier<T>(tache: 'lieux' | 'sorties' | 'zones' | 'gares' | 'sommets' | 'estives' | 'voirie', ligne: Position[], secours: () => Promise<T>): Promise<T> {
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
export const calculerSorties = (ligne: Position[]): Promise<{ sorties: Sortie[]; sentiers: SentiersGardes }> => confier('sorties', ligne, () => sortiesLeLong(ligne));
export const calculerGares = (ligne: Position[]): Promise<Transport[]> => confier('gares', ligne, () => garesLeLong(ligne));
export const calculerSommets = (ligne: Position[]): Promise<Sommet[]> => confier('sommets', ligne, () => sommetsAutour(ligne));
export const calculerZones = (ligne: Position[]): Promise<Zone[]> => confier('zones', ligne, () => zonesLeLong(ligne));
export const calculerVoirie = (ligne: Position[]): Promise<Voirie> => confier('voirie', ligne, () => voirieLeLong(ligne));
export const calculerEstives = (ligne: Position[]): Promise<Passage[]> => confier('estives', ligne, () => estivesLeLong(ligne));
