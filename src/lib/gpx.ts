// Lecture et écriture des fichiers GPX.
import type { Position, Trace, Troncon } from '../types';
import { chainerDansLOrdre, distance } from './geo';
import { MAX_REPERES, typeDepuisNom } from './reperes';

/** Marque les refuges, l'eau et les passages délicats ajoutés à l'export : relus, ils ne doivent pas devenir des repères. */
const LIEU_AJOUTE = 'Carte rando, lieu';

/** Altitudes dignes de foi. Zéro partout : le logiciel ne les connaissait pas, l'IGN les donnera. */
export const altitudesSures = (a: (number | null)[]): (number | null)[] | undefined =>
  a.filter((x) => x !== null).length > a.length * 0.9 && a.some((x) => x) ? a : undefined;

/** Un parcours préparé n'a pas d'heures, ou la même partout : il n'a pas été marché. */
export const heuresSures = (h: (number | null)[]): (number | null)[] | undefined =>
  h.filter((x) => x !== null).length > h.length * 0.8 && new Set(h).size > h.length / 2 ? h : undefined;

const cle = (p: Position): string => `${p[0]},${p[1]}`;

/** 85° : limite des cartes en projection Web Mercator. */
export const surCarte = ([lon, lat]: Position): boolean => Math.abs(lon) <= 180 && Math.abs(lat) <= 85;

/** Un tracé tel que le fichier le décrit : ses segments, coupés aux pauses. */
export interface Groupe {
  nom?: string | undefined;
  debut?: number | undefined;
  segments: { p: Position; alt: number | null; t?: number | null }[][];
}

/** Assemble les tracés lus, quel que soit le format du fichier. */
export function versTrace(groupes: Groupe[], nomParDefaut: string, points: NonNullable<Trace['points']> = []): Trace {
  const altitudes = new Map<string, number>();
  // Par point, et non par endroit : on repasse au même endroit à une autre heure. Les raccords gardent les points tels quels.
  const heures = new Map<Position, number>();
  const lus = groupes.map((g) => ({
    ...g,
    lignes: g.segments.map((s) => s.filter(({ p }) => surCarte(p)).map(({ p, alt, t }) => {
      if (t != null && Number.isFinite(t)) heures.set(p, t);
      if (alt !== null && Number.isFinite(alt)) altitudes.set(cle(p), alt);
      return p;
    })),
  }));
  const morceaux = chainerDansLOrdre(lus.flatMap((g) => g.lignes), 500);
  if (!morceaux.length) throw new Error('Aucun tracé dans ce fichier.');
  const quand = (ligne: Position[]) => heuresSures(ligne.map((p) => heures.get(p) ?? null));
  const hauteurs = (ligne: Position[]) => altitudesSures(ligne.map((p) => altitudes.get(cle(p)) ?? null));
  // Une pause coupe une trace en segments : raccordés, ils ne font qu'un tracé.
  const troncons = lus.flatMap((g, i): Troncon[] => {
    const titre = g.nom || (lus.length > 1 ? `${nomParDefaut}, tracé ${i + 1}` : nomParDefaut);
    const parties = chainerDansLOrdre(g.lignes, 500, true);
    return parties.map((ligne, k) => ({ nom: parties.length > 1 ? `${titre} (${k + 1})` : titre, ligne, altitudes: hauteurs(ligne), heures: quand(ligne), ...(Number.isFinite(g.debut) ? { debut: g.debut } : {}) }));
  });
  const nom = groupes.find((g) => g.nom)?.nom ?? nomParDefaut;
  return { nom, source: 'gpx', morceaux, altitudes: hauteurs(morceaux[0]!), heures: quand(morceaux[0]!), troncons, ...(points.length ? { points } : {}) };
}

const nombre = (s: string | null | undefined): number => Number.parseFloat(s ?? '');
const position = (e: Element): Position => [nombre(e.getAttribute('lon')), nombre(e.getAttribute('lat'))];

export function lireGpx(texte: string, nomParDefaut: string): Trace {
  const doc = new DOMParser().parseFromString(texte, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Fichier GPX illisible.');
  const lireSegment = (segment: Element) =>
    [...segment.querySelectorAll('trkpt, rtept')].map((pt) => ({ p: position(pt), alt: nombre(pt.querySelector('ele')?.textContent), t: Date.parse(pt.querySelector('time')?.textContent ?? '') }));
  // Certains logiciels écrivent le même parcours deux fois, en trace et en route : la trace suffit.
  const traces = [...doc.querySelectorAll(doc.querySelector('trkseg trkpt') ? 'trk' : 'rte')];
  const groupes = traces.map((trace): Groupe => ({
    nom: trace.querySelector(':scope > name')?.textContent?.trim(),
    debut: Date.parse(trace.querySelector('trkpt > time')?.textContent ?? ''),
    segments: trace.localName === 'rte' ? [lireSegment(trace)] : [...trace.querySelectorAll('trkseg')].map(lireSegment),
  }));
  const points = [...doc.querySelectorAll('gpx > wpt')].slice(0, MAX_REPERES).flatMap((pt) => {
    if (!surCarte(position(pt)) || pt.querySelector('src')?.textContent === LIEU_AJOUTE) return [];
    const lire = (balise: string) => pt.querySelector(balise)?.textContent?.trim() || undefined;
    const type = typeDepuisNom(lire('type'));
    const titre = lire('name') ?? '';
    // Un repère sans note porte le nom de son type : inutile de le répéter.
    return [{ position: position(pt), type, note: titre === lire('type') && type !== 'note' ? '' : titre }];
  });
  return versTrace(groupes, nomParDefaut, points);
}

const echapper = (s: string): string =>
  s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);

/** Coupe la trace réelle là où le suivi a été interrompu : on n'invente pas de ligne droite. */
export function couperTrace<T extends { position: Position }>(points: T[], trouM = 200): T[][] {
  const morceaux: T[][] = [];
  points.forEach((p, i) => {
    if (i === 0 || distance(points[i - 1]!.position, p.position) > trouM) morceaux.push([]);
    morceaux.at(-1)!.push(p);
  });
  return morceaux;
}

export interface PointGpx {
  position: Position;
  nom: string;
  type: string;
  /** Icône des montres Garmin ; elle dit aussi que le point vient de l'appli, pas de l'utilisateur. */
  signe?: string;
}

/** `dates` : l'heure de chaque point (ms), dans la même forme que `morceaux` ; `altitudes` aussi ; `points` : endroits isolés, avec leur nom. */
export function ecrireGpx(nom: string, morceaux: Position[][], dates?: number[][], points: PointGpx[] = [], altitudes?: (number | null)[][]): string {
  const point = ([lon, lat]: Position, t?: number, alt?: number | null) => {
    const dedans = `${alt == null ? '' : `<ele>${alt.toFixed(1)}</ele>`}${t === undefined ? '' : `<time>${new Date(t).toISOString()}</time>`}`;
    return `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"${dedans ? `>${dedans}</trkpt>` : '/>'}`;
  };
  const segments = morceaux
    .map((m, i) => `<trkseg>${m.map((p, j) => point(p, dates?.[i]?.[j], altitudes?.[i]?.[j])).join('')}</trkseg>`)
    .join('');
  const isoles = points.map(({ position: [lon, lat], nom: titre, type, signe }) => `<wpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><name>${echapper(titre)}</name>${signe ? `<src>${LIEU_AJOUTE}</src><sym>${signe}</sym>` : ''}<type>${echapper(type)}</type></wpt>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="carte-rando" xmlns="http://www.topografix.com/GPX/1/1">${isoles}<trk><name>${echapper(nom)}</name>${segments}</trk></gpx>\n`;
}

/** Nom de fichier lisible : « Tour de l'Ours (12 km) » → « tour-de-l-ours-12-km ». */
export const nomFichier = (nom: string): string =>
  nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'rando';

export function telechargerFichier(nom: string, contenu: string | Blob, type = 'application/gpx+xml'): void {
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(typeof contenu === 'string' ? new Blob([contenu], { type }) : contenu);
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 60_000);
}
