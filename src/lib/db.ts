// Tout ce que l'appli garde vit dans IndexedDB : randonnées, réglages, trace réelle, tuiles.
// Les tuiles sont rangées par leaflet.offline dans sa propre base.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { getStorageLength, hasTile, removeTile, saveTile } from 'leaflet.offline';
import { longueur } from './geo';
import { assainir, invalide, LONGUEUR_MAX_M } from './partage';
import type { BalisesGardees } from './balises';
import type { SentiersGardes } from './reseau';
import { Relief, tuilesRelief, tuilesReliefFin } from './relief';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee, type Reglages, type Tuile } from '../types';

export interface PointJournal {
  rando: string;
  date: number;
  position: Position;
  precision: number;
  /** Avancement sur le tracé, absent loin de celui-ci. */
  d?: number;
}

export interface Photo {
  id: string;
  rando: string;
  date: number;
  position?: Position;
  /** Avancement sur le parcours, en mètres. */
  d?: number;
  legende: string;
  image: Blob;
}

interface Schema extends DBSchema {
  randonnees: { key: string; value: Randonnee };
  /** Tuiles utilisées par chaque randonnée, pour ne supprimer que celles qui ne servent plus. */
  tuiles: { key: string; value: { id: string; cles: string[] } };
  valeurs: { key: string; value: unknown };
  journal: { key: [string, number]; value: PointJournal };
  relief: { key: string; value: Uint16Array };
  photos: { key: string; value: Photo; indexes: { rando: string } };
}

let base: Promise<IDBPDatabase<Schema>> | undefined;

function ouvrir(): Promise<IDBPDatabase<Schema>> {
  base ??= openDB<Schema>('carte-rando', 3, {
    upgrade(db, avant) {
      if (avant < 2) db.createObjectStore('relief');
      if (avant < 3) db.createObjectStore('photos', { keyPath: 'id' }).createIndex('rando', 'rando');
      if (avant >= 1) return;
      db.createObjectStore('randonnees', { keyPath: 'id' });
      db.createObjectStore('tuiles', { keyPath: 'id' });
      db.createObjectStore('valeurs');
      db.createObjectStore('journal', { keyPath: ['rando', 'date'] });
    },
    // Une version plus récente, ouverte ailleurs, attend que celle-ci libère la base.
    blocking: () => {
      void base?.then((db) => db.close());
      base = undefined;
    },
    // L'iPhone coupe parfois la base d'une appli mise de côté : on la rouvrira au prochain accès.
    terminated: () => {
      base = undefined;
    },
  }).catch((e) => {
    base = undefined;
    throw e;
  });
  return base;
}

/** Rend la rando telle qu'elle est gardée, sans ce qui était illisible. */
export async function enregistrerRandonnee(r: Randonnee): Promise<Randonnee> {
  const saine = assainir(r) ?? invalide();
  await (await ouvrir()).put('randonnees', saine);
  return saine;
}

/** Change une rando déjà enregistrée sans écraser une autre modification faite au même moment. */
export async function modifierRandonnee(id: string, changer: (r: Randonnee) => Partial<Randonnee>): Promise<Randonnee | undefined> {
  const tx = (await ouvrir()).transaction('randonnees', 'readwrite');
  const avant = await tx.store.get(id);
  const changement = avant && changer(avant);
  const maj = avant && (assainir({ ...avant, ...changement }, Object.keys(changement!)) ?? avant);
  if (maj) await tx.store.put(maj);
  await tx.done;
  return maj;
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

/** Libère les tuiles d'une rando, sauf celles qu'une autre utilise. */
export async function supprimerCartes(id: string): Promise<void> {
  const db = await ouvrir();
  const tout = await db.getAll('tuiles');
  const gardees = new Set(tout.filter((t) => t.id !== id).flatMap((t) => t.cles));
  for (const cle of tout.find((t) => t.id === id)?.cles ?? []) if (!gardees.has(cle)) await removeTile(cle);
  await db.delete('tuiles', id);
}

/** Toutes les images d'une rando, calques compris : combien il y en a, puis de quoi les retirer. La rando et sa trace restent. */
export async function compterTuiles(id: string): Promise<number> {
  return (await (await ouvrir()).getAll('tuiles')).filter((t) => t.id === id || t.id.startsWith(`${id}:`)).reduce((n, t) => n + t.cles.length, 0);
}
export async function retirerToutesCartes(id: string): Promise<void> {
  for (const lot of await (await ouvrir()).getAllKeys('tuiles')) if (lot === id || String(lot).startsWith(`${id}:`)) await supprimerCartes(String(lot));
  await modifierRandonnee(id, ({ releves }) => ({ cartes: undefined, releves: { ...releves, cartes: undefined } }));
}

/** Un tracé démesuré, d'une version qui les acceptait, n'a jamais pu avoir de relief : le calculer figerait l'appli. */
const reliefDe = (r: Pick<Randonnee, 'ligne'>): string[] => (longueur(r.ligne) > LONGUEUR_MAX_M ? [] : [...tuilesRelief(r.ligne), ...tuilesReliefFin(r.ligne)]);

/** Réseau de sentiers autour du parcours, pour le rejoindre sans réseau mobile. */
const SENTIERS = 'sentiers:';
/** Itinéraires balisés autour du parcours, pour la carte sans réseau. */
const BALISES = 'balises:';
/** Rend faux si la rando a été retirée pendant la lecture : rien ne l'effacerait plus. */
async function garderAvec(prefixe: string, id: string, v: SentiersGardes | BalisesGardees): Promise<boolean> {
  const tx = (await ouvrir()).transaction(['randonnees', 'valeurs'], 'readwrite');
  const la = (await tx.objectStore('randonnees').getKey(id)) !== undefined;
  if (la) await tx.objectStore('valeurs').put(v, prefixe + id);
  await tx.done;
  return la;
}
export const garderSentiers = (id: string, s: SentiersGardes): Promise<boolean> => garderAvec(SENTIERS, id, s);
export const garderBalises = (id: string, b: BalisesGardees): Promise<boolean> => garderAvec(BALISES, id, b);
export const lireBalises = (id: string): Promise<BalisesGardees | undefined> => lireValeur<BalisesGardees>(BALISES + id);
export const lireSentiers = (id: string): Promise<SentiersGardes | undefined> => lireValeur<SentiersGardes>(SENTIERS + id);

/** Tuiles et relief qu'aucune autre rando n'utilise. */
async function libererCartes({ id, ...reste }: Pick<Randonnee, 'id' | 'ligne'>): Promise<void> {
  const db = await ouvrir();
  // La carte, et les calques gardés avec elle (« id:relief »).
  for (const lot of await db.getAllKeys('tuiles')) if (lot === id || String(lot).startsWith(`${id}:`)) await supprimerCartes(String(lot));
  const reliefGarde = new Set((await db.getAll('randonnees')).filter((r) => r.id !== id).flatMap(reliefDe));
  for (const k of reliefDe(reste)) if (!reliefGarde.has(k)) await db.delete('relief', k);
  await db.delete('valeurs', SENTIERS + id);
  await db.delete('valeurs', BALISES + id);
}

async function effacerTraces(id: string): Promise<void> {
  const db = await ouvrir();
  await db.delete('journal', IDBKeyRange.bound([id, 0], [id, Infinity]));
  for (const photo of await db.getAllKeysFromIndex('photos', 'rando', id)) await db.delete('photos', photo);
  await db.delete('valeurs', `avancement:${id}`);
  await db.delete('valeurs', `controle:${id}`);
}

/** Retire pour de bon la randonnée, sa trace réelle, ses photos et les tuiles qu'aucune autre n'utilise. */
export async function supprimerRandonnee(id: string): Promise<void> {
  const rando = await lireRandonnee(id);
  await libererCartes(rando ?? { id, ligne: [] });
  await effacerTraces(id);
  await (await ouvrir()).delete('randonnees', id);
}

/** Une rando retirée, gardée un mois avec sa trace et ses photos. */
export interface Retiree {
  rando: Randonnee;
  retireeLe: number;
}
const CORBEILLE = 'corbeille:';
const TOUTE_LA_CORBEILLE = () => IDBKeyRange.bound(CORBEILLE, `${CORBEILLE}\uffff`);
export const JOURS_CORBEILLE = 30;

/** Les cartes et le relief, de loin les plus lourds, sont libérés tout de suite. */
export async function mettreALaCorbeille(id: string): Promise<void> {
  const db = await ouvrir();
  const tx = db.transaction(['randonnees', 'valeurs'], 'readwrite');
  const rando = await tx.objectStore('randonnees').get(id);
  if (rando) {
    const { cartes: _cartes, ...reste } = rando;
    if (reste.releves) reste.releves = { ...reste.releves, reseau: undefined, balises: undefined }; // libérés aussi
    await tx.objectStore('valeurs').put({ rando: reste, retireeLe: Date.now() } satisfies Retiree, CORBEILLE + id);
    await tx.objectStore('randonnees').delete(id);
  }
  await tx.done;
  if (rando) await libererCartes(rando);
}

export async function lireCorbeille(): Promise<Retiree[]> {
  return ((await (await ouvrir()).getAll('valeurs', TOUTE_LA_CORBEILLE())) as Retiree[]).sort((a, b) => b.retireeLe - a.retireeLe);
}

export async function sortirDeLaCorbeille(id: string): Promise<void> {
  const tx = (await ouvrir()).transaction(['randonnees', 'valeurs'], 'readwrite');
  const [randos, valeurs] = [tx.objectStore('randonnees'), tx.objectStore('valeurs')];
  const gardee = (await valeurs.get(CORBEILLE + id)) as Retiree | undefined;
  // Déjà revenue par une sauvegarde : celle-là est en service, on n'y touche pas.
  if (gardee && (await randos.getKey(id)) === undefined) await randos.put(gardee.rando);
  await valeurs.delete(CORBEILLE + id);
  await tx.done;
}

export async function effacerDeLaCorbeille(id: string): Promise<void> {
  const db = await ouvrir();
  // Revenue par une sauvegarde : sa trace et ses photos servent encore.
  if ((await db.getKey('randonnees', id)) === undefined) {
    await libererCartes({ id, ligne: [] }); // au cas où l'appli s'était fermée en la retirant
    await effacerTraces(id);
  }
  await db.delete('valeurs', CORBEILLE + id);
}

/** Au lancement : ce qui a passé son mois. */
export async function viderVieilleCorbeille(maintenant = Date.now()): Promise<void> {
  for (const { rando, retireeLe } of await lireCorbeille()) if (maintenant - retireeLe > JOURS_CORBEILLE * 86_400_000) await effacerDeLaCorbeille(rando.id);
}

export const tuilePresente = (cle: string): Promise<boolean> => hasTile(cle);

/** Les clés de toutes les images gardées, lues en une fois : bien plus rapide que de les demander une à une. */
export async function clesTuiles(): Promise<Set<IDBValidKey>> {
  await getStorageLength(); // crée la base de leaflet.offline si besoin : elle n'expose pas ses clés seules
  const db = await openDB('leaflet.offline');
  try {
    return new Set((await Promise.all([...db.objectStoreNames].map((m) => db.getAllKeys(m)))).flat());
  } finally {
    db.close();
  }
}

export const enregistrerTuile = (gabarit: string, t: Tuile, cle: string, blob: Blob) =>
  saveTile({ key: cle, url: cle, urlTemplate: gabarit, ...t, createdAt: Date.now() }, blob);

export async function listerPhotos(id: string): Promise<Photo[]> {
  return (await (await ouvrir()).getAllFromIndex('photos', 'rando', id)).sort((a, b) => a.date - b.date);
}

export async function enregistrerPhoto(p: Photo): Promise<void> {
  await (await ouvrir()).put('photos', p);
}

export async function supprimerPhoto(id: string): Promise<void> {
  await (await ouvrir()).delete('photos', id);
}

export const photoPresente = async (id: string): Promise<boolean> => (await (await ouvrir()).getKey('photos', id)) !== undefined;

/**
 * Ajoute les randos absentes, avec leur trace marchée et leur avancement ; tout ou rien.
 * Une rando déjà là est gardée telle quelle ; sa trace reçoit seulement les points marchés après son dernier.
 * `reglages` et autres valeurs ne servent que si le téléphone n'en a pas.
 */
export async function completer(randos: { rando: Randonnee; avancement?: number; journal: PointJournal[] }[], parDefaut: Record<string, unknown>): Promise<{ randos: number; traces: number }> {
  const tx = (await ouvrir()).transaction(['randonnees', 'journal', 'valeurs'], 'readwrite');
  // Une seule écriture ratée annule l'ensemble : l'erreur est lue sur la transaction.
  tx.done.catch(() => {});
  const [fiches, journal, valeurs] = [tx.objectStore('randonnees'), tx.objectStore('journal'), tx.objectStore('valeurs')];
  const bilan = { randos: 0, traces: 0 };
  for (const r of randos) {
    const { id } = r.rando;
    const connue = (await fiches.getKey(id)) !== undefined;
    const dernier = connue ? (await journal.getAllKeys(IDBKeyRange.bound([id, 0], [id, Infinity]))).at(-1)?.[1] ?? -Infinity : -Infinity;
    const nouveaux = r.journal.filter((p) => p.date > dernier);
    if (!connue) {
      bilan.randos++;
      void fiches.put(r.rando).catch(() => {});
    } else if (nouveaux.length) bilan.traces++;
    for (const p of nouveaux) void journal.put(p).catch(() => {});
    if (r.avancement !== undefined && (!connue || nouveaux.length)) void valeurs.put(r.avancement, `avancement:${r.rando.id}`).catch(() => {});
  }
  for (const [nom, v] of Object.entries(parDefaut)) if (((await valeurs.get(nom)) ?? null) === null) void valeurs.put(v, nom).catch(() => {});
  await tx.done;
  return bilan;
}

export const reliefPresent = async (k: string): Promise<boolean> => (await (await ouvrir()).getKey('relief', k)) !== undefined;

export const lireTuileRelief = async (k: string): Promise<Uint16Array | undefined> => (await ouvrir()).get('relief', k);

export async function enregistrerRelief(k: string, t: Uint16Array): Promise<void> {
  await (await ouvrir()).put('relief', t, k);
}

/** Relief gardé autour d'un parcours ; null si rien n'est téléchargé. */
export async function lireRelief(ligne: Position[]): Promise<Relief | null> {
  const db = await ouvrir();
  const tuiles = new Map<string, Uint16Array>();
  await Promise.all(tuilesRelief(ligne).map(async (k) => {
    const t = await db.get('relief', k);
    if (t) tuiles.set(k, t);
  }));
  return tuiles.size ? new Relief(tuiles) : null;
}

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

/** Une trace venue d'un fichier, écrite d'un bloc. */
export async function remplirJournal(points: PointJournal[]): Promise<void> {
  const tx = (await ouvrir()).transaction('journal', 'readwrite');
  for (const p of points) void tx.store.put(p).catch(() => {}); // l'erreur est lue sur la transaction
  await tx.done;
}

/** Repart de zéro sur le même parcours : avancement et trace réelle. */
export async function effacerSuivi(id: string): Promise<void> {
  const db = await ouvrir();
  await db.delete('journal', IDBKeyRange.bound([id, 0], [id, Infinity]));
  await db.delete('valeurs', `avancement:${id}`);
}

/** Dernière position GPS enregistrée sur cette rando. */
export async function dernierPoint(id: string): Promise<PointJournal | undefined> {
  const curseur = await (await ouvrir()).transaction('journal').store.openCursor(IDBKeyRange.bound([id, 0], [id, Infinity]), 'prev');
  return curseur?.value;
}

export async function lireJournal(id: string): Promise<PointJournal[]> {
  return (await ouvrir()).getAll('journal', IDBKeyRange.bound([id, 0], [id, Infinity]));
}
