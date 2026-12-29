// Tout ce que l'appli garde vit dans IndexedDB : randonnées, réglages, trace réelle, tuiles.
// Les tuiles sont rangées par leaflet.offline dans sa propre base.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { hasTile, removeTile, saveTile } from 'leaflet.offline';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee, type Reglages, type Tuile } from '../types';

export interface PointJournal {
  rando: string;
  date: number;
  position: Position;
  precision: number;
}

interface Schema extends DBSchema {
  randonnees: { key: string; value: Randonnee };
  /** Tuiles utilisées par chaque randonnée, pour ne supprimer que celles qui ne servent plus. */
  tuiles: { key: string; value: { id: string; cles: string[] } };
  valeurs: { key: string; value: unknown };
  journal: { key: [string, number]; value: PointJournal };
}

let base: Promise<IDBPDatabase<Schema>> | undefined;

function ouvrir(): Promise<IDBPDatabase<Schema>> {
  base ??= openDB<Schema>('carte-rando', 1, {
    upgrade(db) {
      db.createObjectStore('randonnees', { keyPath: 'id' });
      db.createObjectStore('tuiles', { keyPath: 'id' });
      db.createObjectStore('valeurs');
      db.createObjectStore('journal', { keyPath: ['rando', 'date'] });
    },
  });
  return base;
}

export async function enregistrerRandonnee(r: Randonnee): Promise<void> {
  await (await ouvrir()).put('randonnees', r);
}

export async function lireRandonnee(id: string): Promise<Randonnee | undefined> {
  return (await ouvrir()).get('randonnees', id);
}

export async function listerRandonnees(): Promise<Randonnee[]> {
  return (await (await ouvrir()).getAll('randonnees')).sort((a, b) => b.creeLe - a.creeLe);
}

export async function associerTuiles(id: string, cles: string[]): Promise<void> {
  await (await ouvrir()).put('tuiles', { id, cles });
}

/** Retire la randonnée, sa trace réelle et les tuiles qu'aucune autre n'utilise. */
export async function supprimerRandonnee(id: string): Promise<void> {
  const db = await ouvrir();
  const tout = await db.getAll('tuiles');
  const gardees = new Set(tout.filter((t) => t.id !== id).flatMap((t) => t.cles));
  for (const cle of tout.find((t) => t.id === id)?.cles ?? []) if (!gardees.has(cle)) await removeTile(cle);
  await db.delete('tuiles', id);
  await db.delete('journal', IDBKeyRange.bound([id, 0], [id, Infinity]));
  await db.delete('randonnees', id);
}

export const tuilePresente = (cle: string): Promise<boolean> => hasTile(cle);

export const enregistrerTuile = (gabarit: string, t: Tuile, cle: string, blob: Blob) =>
  saveTile({ key: cle, url: cle, urlTemplate: gabarit, ...t, createdAt: Date.now() }, blob);

export async function lireValeur<T>(nom: string): Promise<T | undefined> {
  return (await (await ouvrir()).get('valeurs', nom)) as T | undefined;
}

export async function ecrireValeur(nom: string, valeur: unknown): Promise<void> {
  await (await ouvrir()).put('valeurs', valeur, nom);
}

export async function lireReglages(): Promise<Reglages> {
  return { ...REGLAGES_PAR_DEFAUT, ...(await lireValeur<Partial<Reglages>>('reglages')) };
}

export async function ajouterAuJournal(p: PointJournal): Promise<void> {
  await (await ouvrir()).put('journal', p);
}

export async function lireJournal(id: string): Promise<PointJournal[]> {
  return (await ouvrir()).getAll('journal', IDBKeyRange.bound([id, 0], [id, Infinity]));
}
