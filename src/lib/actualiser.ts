// Avec réseau, avant de partir : refaire le relief manquant, les refuges et la météo.
import type { Randonnee } from '../types';
import { enregistrerRelief, lireRandonnee, modifierRandonnee, reliefPresent } from './db';
import { calculerLieux, calculerSorties, calculerZones } from './calcul';
import { profilIgn } from './elevation';
import { pointsHauts, releverMeteo } from './meteo';
import { telechargerRelief } from './relief';
import { longueur } from './geo';
import { direChangements, fusionner, portionDe, type Halte } from './ravitaillement';
import { commercesLeLong } from './sources/commerces';
import { hebergementsLeLong } from './sources/logements';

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
    hebergementsLeLong(avant.ligne, avant.pois),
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
  else if (!pois.value.ignLu) echecs.push('gîtes et campings');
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
      const restants = new Set(pois.value.pois.map((p) => p.id));
      retirees = actuelle.pois.filter((p) => actuelle.nuits.includes(p.id) && !restants.has(p.id)).map((p) => p.nom);
      change.pois = pois.value.pois;
      change.nuits = actuelle.nuits.filter((n) => restants.has(n));
    }
    if (pois.status === 'fulfilled') {
      releves.refuges = lu;
      if (pois.value.ignLu) releves.logements = lu;
    }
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

/** À part : les serveurs d'OpenStreetMap peuvent demander une minute, le reste n'a pas à attendre. */
export async function actualiserCommerces(id: string): Promise<Randonnee | null> {
  const avant = await lireRandonnee(id);
  if (!avant) return null;
  const commerces = await commercesLeLong(avant.ligne);
  return (await modifierRandonnee(id, ({ releves }) => ({ commerces, releves: { ...releves, commerces: Date.now() } }))) ?? null;
}

/** Relit les commerces d'un seul village. */
export async function revoirVillage(id: string, h: Halte): Promise<{ rando: Randonnee; texte: string } | null> {
  const avant = await lireRandonnee(id);
  if (!avant) return null;
  const { de, a } = portionDe(h, longueur(avant.ligne));
  const lus = await commercesLeLong(avant.ligne, { de, a });
  const rando = await modifierRandonnee(id, ({ commerces = [] }) => ({ commerces: fusionner(commerces, lus, de, a, Date.now()) }));
  return rando ? { rando, texte: direChangements(avant.commerces?.filter((c) => (c.d >= de && c.d <= a) || lus.some((l) => l.id === c.id)) ?? [], lus) } : null;
}
