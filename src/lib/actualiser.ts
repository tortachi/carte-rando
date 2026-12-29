// Avec réseau, avant de partir : refaire le relief manquant, les refuges et la météo.
import type { Randonnee } from '../types';
import { enregistrerRelief, lireRandonnee, modifierRandonnee, reliefPresent } from './db';
import { calculerLieux, calculerSorties, calculerZones } from './calcul';
import { profilIgn } from './elevation';
import { pointsHauts, releverMeteo } from './meteo';
import { telechargerRelief } from './relief';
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
  const [pois, meteo, lieux, sorties, terrain, zones] = await Promise.allSettled([
    poisLeLong(avant.ligne),
    releverMeteo(pointsHauts(avant.ligne, relief ?? avant.profil)),
    calculerLieux(avant.ligne),
    calculerSorties(avant.ligne),
    telechargerRelief(avant.ligne, reliefPresent, enregistrerRelief),
    calculerZones(avant.ligne),
  ]);

  const echecs: string[] = [];
  let retirees: string[] = [];
  if (!relief && reliefManquant) echecs.push('relief');
  if (pois.status === 'rejected') echecs.push('refuges');
  if (meteo.status === 'rejected') echecs.push('météo');
  if (lieux.status === 'rejected') echecs.push('lieux à voir');
  if (sorties.status === 'rejected') echecs.push('échappatoires');
  if (terrain.status === 'rejected') echecs.push('relief 3D');
  if (zones.status === 'rejected') echecs.push('zones réglementées');

  // Relue dans la même opération : les nuits ont pu changer pendant les requêtes.
  const rando = await modifierRandonnee(id, (actuelle) => {
    const lu = Date.now();
    const releves = { ...actuelle.releves };
    const change: Partial<Randonnee> = { manques: actuelle.manques.filter((m) => echecs.includes(m)) };
    if (relief) change.profil = relief;
    if (meteo.status === 'fulfilled') change.meteo = meteo.value;
    if (pois.status === 'fulfilled') {
      const restants = new Set(pois.value.map((p) => p.id));
      retirees = actuelle.pois.filter((p) => actuelle.nuits.includes(p.id) && !restants.has(p.id)).map((p) => p.nom);
      change.pois = pois.value;
      change.nuits = actuelle.nuits.filter((n) => restants.has(n));
    }
    if (pois.status === 'fulfilled') releves.refuges = lu;
    if (lieux.status === 'fulfilled') {
      change.lieux = lieux.value;
      releves.lieux = lu;
    }
    if (sorties.status === 'fulfilled') {
      change.sorties = sorties.value;
      releves.sorties = lu;
    }
    if (zones.status === 'fulfilled') {
      change.zones = zones.value;
      releves.zones = lu;
    }
    // Le terrain ne change pas : on garde la date du premier téléchargement.
    if (terrain.status === 'fulfilled') releves.relief ??= lu;
    change.releves = releves;
    return change;
  });
  return rando ? { rando, echecs, retirees } : null;
}
