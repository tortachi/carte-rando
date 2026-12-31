// Sauvegarde complète dans un fichier : randos, sac, traces marchées, photos et réglages. Sans les cartes, à retélécharger.
// Format : une ligne « carte-rando-sauvegarde 1 <octets> », la description en JSON, puis les images bout à bout.
// Les images restent telles quelles : pas de conversion, qui saturerait la mémoire d'un téléphone.
import { REGLAGES_PAR_DEFAUT, type Randonnee, type Reglages } from '../types';
import { aujourdHui } from './dates';
import * as db from './db';
import { telechargerFichier } from './gpx';
import { lireChoix, type ChoixCalques } from './calques';
import { lireMesGr, reunirGr, type GrSuivi } from './mesGr';
import type { Brouillon } from './dessin';
import { lireDivers, reunirDivers, type Divers } from './perso';
import { brouillon, chaine, essayer, invalide, lireFiche, liste, nombre, objet, option, position, sansCartes } from './partage';

const FORMAT = 'carte-rando-sauvegarde';

type PhotoDecrite = Omit<db.Photo, 'image'> & { taille: number };

export interface Contenu {
  creeLe: number;
  reglages: Reglages;
  randos: { rando: Randonnee; avancement?: number; journal: db.PointJournal[] }[];
  photos: PhotoDecrite[];
  /** Tracé à la main commencé, et calques choisis. */
  dessin?: Brouillon;
  calques?: ChoixCalques;
  /** Longs itinéraires marchés en plusieurs fois. */
  mesGr?: GrSuivi[];
  /** Fiche médicale, modèles de sac, objectif de l'année. */
  divers?: Divers;
}

export interface Lue {
  contenu: Contenu;
  image: (rang: number) => Blob;
  /** Ce qui était illisible, nommé pour l'utilisateur : le reste du fichier est gardé. */
  abimes: string[];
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

type Objet = Record<string, unknown>;

/** Une rando dont une partie est abîmée : le tracé est repris, avec chaque autre partie lisible. Rien sans tracé. */
function reparer(r: Objet, id: string): Randonnee | undefined {
  let saine: Objet = { nom: essayer(() => chaine(r.nom)) ?? 'Rando sans nom', creeLe: essayer(() => nombre(r.creeLe)) ?? 0, ligne: r.ligne, profil: [], pois: [], nuits: [], manques: [] };
  if (!essayer(() => lireFiche(saine, id))) return undefined;
  const perdues: string[] = [];
  for (const cle of Object.keys(r)) {
    if (cle === 'nom' || cle === 'creeLe' || cle === 'ligne') continue;
    const essai = { ...saine, [cle]: r[cle] };
    if (essayer(() => lireFiche(essai, id))) saine = essai;
    else perdues.push(cle);
  }
  if (perdues.includes('pois')) saine.nuits = [];
  const manques = [...(saine.manques as string[]), ...(perdues.includes('profil') ? ['relief'] : []), ...(perdues.includes('pois') ? ['refuges'] : [])];
  return lireFiche({ ...saine, manques: [...new Set(manques)] }, id);
}

/** Relit et vérifie tout le fichier avant que quoi que ce soit ne soit enregistré. Une partie abîmée ne fait pas perdre le reste. */
export async function lireSauvegarde(fichier: Blob): Promise<Lue> {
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
  const abimes: string[] = [];
  const randos = liste(o.randos).flatMap((v): Contenu['randos'] => {
    const x = objet(v);
    const r = objet(x.rando);
    const id = identifiant(r.id);
    const nom = typeof r.nom === 'string' ? r.nom : 'rando sans nom';
    const intacte = essayer(() => lireFiche(r, id));
    const rando = intacte ?? reparer(r, id);
    const points = liste(x.journal, 2_000_000);
    const journal = points.flatMap((v): db.PointJournal[] => {
      const lu = essayer((): db.PointJournal => {
        const p = objet(v);
        return { rando: id, date: nombre(p.date), position: position(p.position), precision: nombre(p.precision), ...option('d', p.d, nombre) };
      });
      return lu ? [lu] : [];
    });
    if (!rando) {
      abimes.push(`« ${nom} » : tracé illisible, rando non reprise`);
      return [];
    }
    if (!intacte) abimes.push(`« ${nom} » : reprise en partie, touchez « Actualiser »`);
    if (journal.length < points.length) abimes.push(`« ${nom} » : trace marchée, points illisibles : ${points.length - journal.length}`);
    const avancement = essayer(() => option('avancement', x.avancement, nombre));
    return [{ rando, journal, ...avancement }];
  });
  const annoncees = new Set(liste(o.randos).map((v) => objet(objet(v).rando).id));
  const connues = new Set(randos.map((r) => r.rando.id));
  let photosAbimees = 0;
  const photos = liste(o.photos).map((v): PhotoDecrite => {
    const p = objet(v);
    const taille = nombre(p.taille);
    const rando = identifiant(p.rando);
    if (!annoncees.has(rando) || !Number.isInteger(taille) || taille < 0) invalide();
    const [date, legende] = [essayer(() => nombre(p.date)), essayer(() => chaine(p.legende))];
    const [lieu, d] = [essayer(() => option('position', p.position, position)), essayer(() => option('d', p.d, nombre))];
    if (date === undefined || legende === undefined || !lieu || !d) photosAbimees++;
    return { id: identifiant(p.id), rando, date: date ?? 0, legende: legende ?? '', taille, ...lieu, ...d };
  });
  if (photosAbimees) abimes.push(`photos reprises sans leur lieu, leur date ou leur légende : ${photosAbimees}`);
  const debuts: number[] = [];
  let ici = fin;
  for (const p of photos) {
    debuts.push(ici);
    ici += p.taille;
  }
  if (ici !== fichier.size) invalide(); // copie interrompue
  // La taille de chaque photo situe la suivante : celles d'une rando perdue ne sont retirées qu'ici.
  const gardees = photos.flatMap((p, i) => (connues.has(p.rando) ? [{ p, debut: debuts[i]! }] : []));
  const dessin = o.dessin === undefined ? undefined : essayer(() => brouillon(o.dessin));
  if (o.dessin !== undefined && !dessin) abimes.push('tracé à la main commencé');
  const mesGr = lireMesGr(o.mesGr);
  if (Array.isArray(o.mesGr) && mesGr.length < o.mesGr.length) abimes.push('GR en plusieurs fois');
  return {
    contenu: {
      creeLe: nombre(o.creeLe), reglages: lireReglages(o.reglages), randos, photos: gardees.map((x) => x.p),
      ...(dessin ? { dessin } : {}), ...(o.calques === undefined ? {} : { calques: lireChoix(o.calques) }), ...(mesGr.length ? { mesGr } : {}),
      ...(o.divers === undefined ? {} : { divers: lireDivers(o.divers) }),
    },
    image: (rang) => fichier.slice(gardees[rang]!.debut, gardees[rang]!.debut + gardees[rang]!.p.taille, 'image/jpeg'),
    abimes,
  };
}

/** Le fichier, relu aussitôt : mieux vaut apprendre maintenant qu'une partie ne se restaurerait pas. */
export async function sauvegarder(): Promise<{ fichier: Blob; randos: number; photos: number; abimes: string[] }> {
  const liste = await db.listerRandonnees();
  const randos = await Promise.all(liste.map(async (r) => {
    const avancement = await db.lireValeur<number>(`avancement:${r.id}`);
    return { rando: sansCartes(r), journal: await db.lireJournal(r.id), ...(typeof avancement === 'number' ? { avancement } : {}) };
  }));
  const photos = (await Promise.all(liste.map((r) => db.listerPhotos(r.id)))).flat();
  const dessin = await db.lireValeur<Brouillon | null>('dessin');
  const calques = await db.lireValeur<ChoixCalques>('calques');
  const mesGr = lireMesGr(await db.lireValeur('mesGr'));
  const divers = lireDivers(await db.lireValeur('divers'));
  const fichier = assembler({
    creeLe: Date.now(), reglages: await db.lireReglages(), randos,
    ...(dessin?.dessin.points.length ? { dessin } : {}), ...(calques ? { calques } : {}), ...(mesGr.length ? { mesGr } : {}),
    ...(Object.keys(divers).length ? { divers } : {}),
  }, photos);
  const { contenu, abimes } = await lireSauvegarde(fichier);
  return { fichier, randos: contenu.randos.length, photos: contenu.photos.length, abimes };
}

export const casse = (abimes: string[]): string => (abimes.length ? ` ⚠ Abîmé : ${abimes.join(' ; ')}.` : '');
export const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Donne le fichier au téléphone et retient le jour ; le texte dit ce qu'il contient. */
export async function exporterSauvegarde(): Promise<{ quand: number; texte: string }> {
  const { fichier, randos, photos, abimes } = await sauvegarder();
  telechargerFichier(`carte-rando-${aujourdHui()}.sauvegarde`, fichier);
  const quand = Date.now();
  await db.ecrireValeur('sauvegarde', quand);
  return { quand, texte: `✓ Fichier créé et relu : ${pluriel(randos, 'rando')}, ${pluriel(photos, 'photo')}, ${Math.max(0.1, fichier.size / 1e6).toFixed(1).replace('.', ',')} Mo. Rangez-le ailleurs que sur ce téléphone.${casse(abimes)}` };
}

export interface Bilan {
  randos: number;
  /** Randos déjà là, dont la trace marchée a été complétée. */
  traces: number;
  photos: number;
  abimes: string[];
}

/**
 * Ajoute ce qui manque sur ce téléphone, sans rien y remplacer.
 * Relancée après un échec (téléphone plein), elle reprend où elle s'était arrêtée.
 */
export async function restaurer(fichier: Blob): Promise<Bilan> {
  const { contenu, image, abimes } = await lireSauvegarde(fichier);
  const valeurs = { reglages: contenu.reglages, ...(contenu.dessin ? { dessin: contenu.dessin } : {}), ...(contenu.calques ? { calques: contenu.calques } : {}) };
  const bilan: Bilan = { ...(await db.completer(contenu.randos, valeurs)), photos: 0, abimes };
  if (contenu.mesGr) await db.ecrireValeur('mesGr', reunirGr(lireMesGr(await db.lireValeur('mesGr')), contenu.mesGr));
  if (contenu.divers) await db.ecrireValeur('divers', reunirDivers(lireDivers(await db.lireValeur('divers')), contenu.divers));
  for (const [i, { taille: _taille, ...p }] of contenu.photos.entries()) {
    if (await db.photoPresente(p.id)) continue;
    // Copie en mémoire : une image qui pointe encore vers le fichier choisi serait perdue avec lui.
    await db.enregistrerPhoto({ ...p, image: new Blob([await image(i).arrayBuffer()], { type: 'image/jpeg' }) });
    bilan.photos++;
  }
  return bilan;
}
