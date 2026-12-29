// Avec réseau, avant de partir : refaire le relief manquant, les refuges et la météo.
import type { Randonnee } from '../types';
import { lireRandonnee, modifierRandonnee } from './db';
import { profilIgn } from './elevation';
import { pointsHauts, releverMeteo } from './meteo';
import { poisLeLong } from './sources/refuges';

export interface Actualisation {
  rando: Randonnee;
  /** Ce qui n'a pas pu être relu : l'ancienne version est gardée. */
  echecs: string[];
  /** Refuges choisis pour la nuit et qui ne sont plus proposés (fermés, détruits ou retirés). */
  retirees: string[];
}

export async function actualiser(id: string): Promise<Actualisation | null> {
  const avant = await lireRandonnee(id);
  if (!avant) return null;
  const reliefManquant = !avant.profil.some((p) => p.alt !== null);
  const relief = reliefManquant ? await profilIgn(avant.ligne).catch(() => null) : null;
  const [pois, meteo] = await Promise.allSettled([
    poisLeLong(avant.ligne),
    releverMeteo(pointsHauts(avant.ligne, relief ?? avant.profil)),
  ]);

  const echecs: string[] = [];
  let retirees: string[] = [];
  if (!relief && reliefManquant) echecs.push('relief');
  if (pois.status === 'rejected') echecs.push('refuges');
  if (meteo.status === 'rejected') echecs.push('météo');

  // Relue dans la même opération : les nuits ont pu changer pendant les requêtes.
  const rando = await modifierRandonnee(id, (actuelle) => {
    const change: Partial<Randonnee> = { manques: actuelle.manques.filter((m) => echecs.includes(m)) };
    if (relief) change.profil = relief;
    if (meteo.status === 'fulfilled') change.meteo = meteo.value;
    if (pois.status === 'fulfilled') {
      const restants = new Set(pois.value.map((p) => p.id));
      retirees = actuelle.pois.filter((p) => actuelle.nuits.includes(p.id) && !restants.has(p.id)).map((p) => p.nom);
      change.pois = pois.value;
      change.nuits = actuelle.nuits.filter((n) => restants.has(n));
    }
    return change;
  });
  return rando ? { rando, echecs, retirees } : null;
}
