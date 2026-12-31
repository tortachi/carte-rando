// Copie d'une rando pour la préparer autrement : même parcours, sans ce qui appartient à la première sortie.
import type { Randonnee } from '../types';
import { sansCartes } from './partage';

export function dupliquer(r: Randonnee, maintenant = Date.now()): Randonnee {
  const { prevenu: _prevenu, reservations: _reservations, depart: _depart, sac: _sac, perso, ...reste } = sansCartes(r);
  const { avis: _avis, frais: _frais, ...garde } = perso ?? {};
  return { ...reste, id: `${maintenant.toString(36)}c`, creeLe: maintenant, nom: `${r.nom} (copie)`.slice(0, 120), ...(Object.keys(garde).length ? { perso: garde } : {}) };
}
