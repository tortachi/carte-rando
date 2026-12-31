// Ouvre un tracé quel que soit son format, reconnu à son contenu : GPX, KML, KMZ, TCX, FIT, ou un ZIP qui en contient.
import type { Position, Trace } from '../types';
import { estFit, lireFit } from './fit';
import { lireGpx, surCarte, versTrace, type Groupe } from './gpx';
import { MAX_REPERES } from './reperes';
import { rassembler } from './reunir';

/** Échec dont le message explique quoi faire. */
export class Illisible extends Error {}

/** Un petit fichier compressé peut en contenir un énorme. */
const DECOMPRESSE_MAX = 100e6;

async function decompresser(octets: Uint8Array<ArrayBuffer>, format: 'deflate-raw' | 'gzip'): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === 'undefined') throw new Illisible('Ce téléphone ne sait pas ouvrir les fichiers compressés. Décompressez-le d’abord, puis importez le fichier obtenu.');
  const lecteur = new Response(octets).body!.pipeThrough(new DecompressionStream(format)).getReader();
  const bouts: Uint8Array[] = [];
  let taille = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    bouts.push(value);
    if ((taille += value.length) > DECOMPRESSE_MAX) {
      await lecteur.cancel();
      throw new Illisible('Fichier trop gros une fois décompressé.');
    }
  }
  const tout = new Uint8Array(taille);
  let i = 0;
  for (const b of bouts) {
    tout.set(b, i);
    i += b.length;
  }
  return tout;
}

/** Fichiers d'un ZIP dont le nom convient, d'après sa table, écrite à la fin. */
async function lireZip(o: Uint8Array<ArrayBuffer>, garder: (nom: string) => boolean): Promise<{ nom: string; octets: Uint8Array<ArrayBuffer> }[]> {
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
  let fin = o.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error('ZIP sans table.');
  const fichiers: { nom: string; octets: Uint8Array<ArrayBuffer> }[] = [];
  let reste = DECOMPRESSE_MAX;
  for (let n = v.getUint16(fin + 10, true), i = v.getUint32(fin + 16, true); n > 0; n--) {
    const [methode, taille, long, extra, note, debut] = [v.getUint16(i + 10, true), v.getUint32(i + 20, true), v.getUint16(i + 28, true), v.getUint16(i + 30, true), v.getUint16(i + 32, true), v.getUint32(i + 42, true)];
    const nom = new TextDecoder().decode(o.subarray(i + 46, i + 46 + long));
    i += 46 + long + extra + note;
    if (!garder(nom)) continue;
    const ici = debut + 30 + v.getUint16(debut + 26, true) + v.getUint16(debut + 28, true);
    const contenu = o.subarray(ici, ici + taille);
    const octets = methode === 0 ? contenu : await decompresser(contenu, 'deflate-raw');
    if ((reste -= octets.length) < 0) throw new Illisible('Fichier trop gros une fois décompressé.');
    fichiers.push({ nom, octets });
  }
  return fichiers;
}

const elements = (e: Document | Element, nom: string): Element[] => [...e.getElementsByTagNameNS('*', nom)];
const texteDe = (e: Element, nom: string): string | undefined => elements(e, nom)[0]?.textContent?.trim() || undefined;
const coordonnees = (t: string, separateur: RegExp | string) => {
  const [lon, lat, alt] = t.split(separateur).map(Number.parseFloat);
  return { p: [lon ?? NaN, lat ?? NaN] as Position, alt: alt ?? null };
};

function lireKml(doc: Document, nomParDefaut: string): Trace {
  const reperes = elements(doc, 'Placemark');
  const groupes = reperes.flatMap((r): Groupe[] => {
    const lignes = elements(r, 'LineString').map((l) => (texteDe(l, 'coordinates') ?? '').split(/\s+/).map((c) => coordonnees(c, ',')));
    const suivis = elements(r, 'Track').map((t) => {
      const heures = elements(t, 'when').map((w) => Date.parse(w.textContent!.trim()));
      return elements(t, 'coord').map((c, i) => ({ ...coordonnees(c.textContent!.trim(), /\s+/), t: heures[i] ?? null }));
    });
    const segments = [...lignes, ...suivis].filter((s) => s.length > 1);
    const quand = elements(r, 'Track')[0];
    return segments.length ? [{ nom: texteDe(r, 'name'), debut: Date.parse((quand && texteDe(quand, 'when')) ?? ''), segments }] : [];
  });
  if (!groupes.length && elements(doc, 'NetworkLink').length) throw new Illisible('Ce fichier n’est qu’un lien vers une carte en ligne. Dans Google My Maps, exportez en KML sans cocher « garder les données à jour ».');
  const points = reperes.flatMap((r) => {
    const c = elements(r, 'Point')[0];
    const { p } = coordonnees((c && texteDe(c, 'coordinates')) ?? '', ',');
    return surCarte(p) ? [{ position: p, type: 'note' as const, note: texteDe(r, 'name') ?? '' }] : [];
  }).slice(0, MAX_REPERES);
  return versTrace(groupes, nomParDefaut, points);
}

function lireTcx(doc: Document, nomParDefaut: string): Trace {
  const groupes = [...elements(doc, 'Activity'), ...elements(doc, 'Course')].map((a): Groupe => ({
    nom: a.localName === 'Course' ? texteDe(a, 'Name') : undefined,
    debut: Date.parse(texteDe(a, 'Time') ?? ''),
    segments: elements(a, 'Track').map((t) => elements(t, 'Trackpoint').map((pt) => ({
      p: [Number.parseFloat(texteDe(pt, 'LongitudeDegrees') ?? ''), Number.parseFloat(texteDe(pt, 'LatitudeDegrees') ?? '')] as Position,
      alt: Number.parseFloat(texteDe(pt, 'AltitudeMeters') ?? ''),
      t: Date.parse(texteDe(pt, 'Time') ?? ''),
    }))),
  }));
  return versTrace(groupes, nomParDefaut);
}

const EXTENSION = /\.(gpx|kml|kmz|tcx|fit|zip|gz)$/i;
const sansExtension = (nom: string): string => nom.replace(/^.*\//, '').replace(EXTENSION, '').replace(EXTENSION, '');

async function lireOctets(o: Uint8Array<ArrayBuffer>, nom: string): Promise<Trace> {
  if (estFit(o)) return lireFit(o, sansExtension(nom));
  if (o[0] === 0x1f && o[1] === 0x8b) return lireOctets(await decompresser(o, 'gzip'), nom);
  if (o[0] === 0x50 && o[1] === 0x4b) {
    // « __MACOSX » : copies vides ajoutées par les Mac.
    const dedans = await lireZip(o, (n) => /\.(gpx|kml|tcx|fit)$/i.test(n) && !n.startsWith('__MACOSX'));
    if (!dedans.length) throw new Illisible('Aucun tracé dans ce fichier compressé.');
    // Dans un KMZ, le tracé s'appelle « doc.kml » : le nom du fichier en dit plus.
    const traces = await Promise.all(dedans.map((f) => lireOctets(f.octets, dedans.length > 1 ? f.nom : nom)));
    return traces.length > 1 ? rassembler(traces) : traces[0]!;
  }
  const texte = new TextDecoder().decode(o);
  const racine = /<(?:\w+:)?(gpx|kml|TrainingCenterDatabase)[\s>]/i.exec(texte)?.[1]?.toLowerCase();
  if (racine === 'gpx') return lireGpx(texte, sansExtension(nom));
  if (!racine) throw new Error('Format inconnu.');
  const doc = new DOMParser().parseFromString(texte, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Fichier illisible.');
  return (racine === 'kml' ? lireKml : lireTcx)(doc, sansExtension(nom));
}

export const lireFichierTrace = async (f: File): Promise<Trace> => lireOctets(new Uint8Array(await f.arrayBuffer()), f.name);
