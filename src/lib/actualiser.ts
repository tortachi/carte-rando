// Avec réseau, avant de partir : refaire le relief manquant, les refuges et la météo.
import type { Randonnee } from '../types';
import { enregistrerRandonnee, lireRandonnee } from './db';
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

  // Relue : les nuits ont pu changer pendant les requêtes.
  const actuelle = await lireRandonnee(id);
  if (!actuelle) return null;
  const rando: Randonnee = { ...actuelle };
  const echecs: string[] = [];
  let retirees: string[] = [];

  if (relief) rando.profil = relief;
  else if (reliefManquant) echecs.push('relief');
  if (pois.status === 'fulfilled') {
    const restants = new Set(pois.value.map((p) => p.id));
    retirees = actuelle.pois.filter((p) => actuelle.nuits.includes(p.id) && !restants.has(p.id)).map((p) => p.nom);
    rando.pois = pois.value;
    rando.nuits = actuelle.nuits.filter((n) => restants.has(n));
  } else echecs.push('refuges');
  if (meteo.status === 'fulfilled') rando.meteo = meteo.value;
  else echecs.push('météo');

  rando.manques = actuelle.manques.filter((m) => echecs.includes(m));
  await enregistrerRandonnee(rando);
  return { rando, echecs, retirees };
}
