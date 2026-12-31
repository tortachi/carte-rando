// Relit le niveau des rivières près du parcours : après un orage, il change en quelques heures.
import { rivieresLeLong } from '../lib/sources/rivieres';
import { loinDeFrance } from '../lib/territoires';
import type { Randonnee } from '../types';
import { useRelecture, type Relecture } from './useRelecture';

const relire = async ({ ligne }: Randonnee) => ({ rivieres: await rivieresLeLong(ligne) });

export const useRivieres = (rando: Randonnee, surModifier: (c: Partial<Randonnee>) => unknown): Relecture =>
  useRelecture('rivières', rando, loinDeFrance(rando.ligne) ? Infinity : (rando.rivieres?.luLe ?? 0), relire, surModifier);
