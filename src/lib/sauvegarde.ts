// Sauvegarde complète dans un fichier : randos, sac, traces marchées, photos et réglages. Sans les cartes, à retélécharger.
// Format : une ligne « carte-rando-sauvegarde 1 <octets> », la description en JSON, puis les images bout à bout.
// Les images restent telles quelles : pas de conversion, qui saturerait la mémoire d'un téléphone.
import { REGLAGES_PAR_DEFAUT, type Randonnee, type Reglages } from '../types';
import * as db from './db';
import { chaine, invalide, liste, lireRando, nombre, objet, option, position, sansCartes, signalement } from './partage';

const FORMAT = 'carte-rando-sauvegarde';

type PhotoDecrite = Omit<db.Photo, 'image'> & { taille: number };

export interface Contenu {
  creeLe: number;
  reglages: Reglages;
  randos: { rando: Randonnee; avancement?: number; journal: db.PointJournal[] }[];
  photos: PhotoDecrite[];
}

export function assembler(contenu: Omit<Contenu, 'photos'>, photos: db.Photo[]): Blob {
  const json = new Blob([JSON.stringify({ ...contenu, photos: photos.map(({ image, ...p }) => ({ ...p, taille: image.size })) })]);
  return new Blob([`${FORMAT} 1 ${json.size}\n`, json, ...photos.map((p) => p.image)], { type: 'application/octet-stream' });
}

const identifiant = (v: unknown): string => (/^[\w-]{1,60}$/.test(chaine(v)) ? (v as string) : invalide());

function lireReglages(v: unknown): Reglages {
  const lus = objet(v);
  const garder = Object.entries(REGLAGES_PAR_DEFAUT).map(([cle, defaut]) => {
    const x = lus[cle];
    return [cle, typeof x === typeof defaut && (typeof x !== 'number' || (Number.isFinite(x) && x > 0)) ? x : defaut];
  });
  const reglages = Object.fromEntries(garder) as Reglages;
  return { ...reglages, duree: ['longue', 'courte', 'toutes'].includes(reglages.duree) ? reglages.duree : REGLAGES_PAR_DEFAUT.duree };
}

/** Relit et vérifie tout le fichier avant que quoi que ce soit ne soit enregistré. */
export async function lireSauvegarde(fichier: Blob): Promise<{ contenu: Contenu; image: (rang: number) => Blob }> {
  const entete = /^carte-rando-sauvegarde 1 (\d{1,10})\n/.exec(await fichier.slice(0, 60).text()) ?? invalide();
  const debut = entete[0].length;
  const fin = debut + Number(entete[1]);
  let brut: unknown;
  try {
    brut = JSON.parse(await fichier.slice(debut, fin).text());
  } catch {
    invalide();
  }
  const o = objet(brut);
  const randos = liste(o.randos).map((v) => {
    const x = objet(v);
    const r = objet(x.rando);
    const id = identifiant(r.id);
    const rando: Randonnee = {
      ...lireRando(r, id, nombre(r.creeLe)),
      ...option('sac', r.sac, (s) => liste(s).map(chaine)),
      ...option('sacPerso', r.sacPerso, (s) => liste(s).map(chaine)),
      ...option('signalements', r.signalements, (s) => liste(s).map(signalement)),
    };
    const journal = liste(x.journal, 2_000_000).map((v): db.PointJournal => {
      const p = objet(v);
      return { rando: id, date: nombre(p.date), position: position(p.position), precision: nombre(p.precision), ...option('d', p.d, nombre) };
    });
    return { rando, journal, ...option('avancement', x.avancement, nombre) };
  });
  const connues = new Set(randos.map((r) => r.rando.id));
  const photos = liste(o.photos).map((v): PhotoDecrite => {
    const p = objet(v);
    const taille = nombre(p.taille);
    const rando = identifiant(p.rando);
    if (!connues.has(rando) || !Number.isInteger(taille) || taille < 0) invalide();
    return { id: identifiant(p.id), rando, date: nombre(p.date), legende: chaine(p.legende), taille, ...option('position', p.position, position), ...option('d', p.d, nombre) };
  });
  const debuts: number[] = [];
  let ici = fin;
  for (const p of photos) {
    debuts.push(ici);
    ici += p.taille;
  }
  if (ici !== fichier.size) invalide(); // copie interrompue
  return {
    contenu: { creeLe: nombre(o.creeLe), reglages: lireReglages(o.reglages), randos, photos },
    image: (rang) => fichier.slice(debuts[rang]!, debuts[rang]! + photos[rang]!.taille, 'image/jpeg'),
  };
}

export async function sauvegarder(): Promise<Blob> {
  const liste = await db.listerRandonnees();
  const randos = await Promise.all(liste.map(async (r) => {
    const avancement = await db.lireValeur<number>(`avancement:${r.id}`);
    return { rando: sansCartes(r), journal: await db.lireJournal(r.id), ...(typeof avancement === 'number' ? { avancement } : {}) };
  }));
  const photos = (await Promise.all(liste.map((r) => db.listerPhotos(r.id)))).flat();
  return assembler({ creeLe: Date.now(), reglages: await db.lireReglages(), randos }, photos);
}

export interface Bilan {
  randos: number;
  photos: number;
}

/**
 * Ajoute ce qui manque sur ce téléphone, sans rien y remplacer.
 * Relancée après un échec (téléphone plein), elle reprend où elle s'était arrêtée.
 */
export async function restaurer(fichier: Blob): Promise<Bilan> {
  const { contenu, image } = await lireSauvegarde(fichier);
  const bilan: Bilan = { randos: await db.completer(contenu.randos, contenu.reglages), photos: 0 };
  for (const [i, { taille: _taille, ...p }] of contenu.photos.entries()) {
    if (await db.photoPresente(p.id)) continue;
    // Copie en mémoire : une image qui pointe encore vers le fichier choisi serait perdue avec lui.
    await db.enregistrerPhoto({ ...p, image: new Blob([await image(i).arrayBuffer()], { type: 'image/jpeg' }) });
    bilan.photos++;
  }
  return bilan;
}
