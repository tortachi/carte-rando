// En marche, relit la météo seule dès que le réseau revient : une prévision vieillit en quelques heures.
import { pointsHauts, releverMeteo } from '../lib/meteo';
import type { Randonnee } from '../types';
import { useRelecture, type Relecture } from './useRelecture';

const relire = async ({ ligne, profil }: Randonnee) => ({ meteo: await releverMeteo(pointsHauts(ligne, profil)) });

export const useMeteoFraiche = (rando: Randonnee, surModifier: (c: Partial<Randonnee>) => void): Relecture =>
  useRelecture('météo en marche', rando, rando.meteo?.releveLe ?? 0, relire, surModifier);
