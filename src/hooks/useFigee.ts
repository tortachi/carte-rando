// La rando telle qu'à son ouverture : relue dans la base, elle revient avec un tracé identique mais une autre référence.
import { useRef } from 'react';
import type { Randonnee } from '../types';

/** Ne change qu'avec l'identifiant : la carte ne se recadre pas et la 3D ne se recharge pas à chaque enregistrement. */
export function useFigee<T extends Randonnee | null>(rando: T): T {
  const figee = useRef(rando);
  if (figee.current?.id !== rando?.id) figee.current = rando;
  return figee.current;
}
