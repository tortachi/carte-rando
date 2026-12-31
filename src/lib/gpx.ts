// Lecture et écriture des fichiers GPX.
import type { Position, Trace, Troncon } from '../types';
import { chainerDansLOrdre, distance } from './geo';
import { MAX_REPERES, typeDepuisNom } from './reperes';

/** Marque les refuges, l'eau et les passages délicats ajoutés à l'export : relus, ils ne doivent pas devenir des repères. */
const LIEU_AJOUTE = 'Carte rando, lieu';

/** Altitudes dignes de foi. Zéro partout : le logiciel ne les connaissait pas, l'IGN les donnera. */
export const altitudesSures = (a: (number | null)[]): (number | null)[] | undefined =>
  a.filter((x) => x !== null).length > a.length * 0.9 && a.some((x) => x) ? a : undefined;

const cle = (p: Position): string => `${p[0]},${p[1]}`;

export function lireGpx(texte: string, nomParDefaut: string): Trace {
  const doc = new DOMParser().parseFromString(texte, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Fichier GPX illisible.');
  const altitudes = new Map<string, number>();
  // Certains logiciels écrivent le même parcours deux fois, en trace et en route : la trace suffit.
  const segments = doc.querySelector('trkseg trkpt') ? 'trkseg' : 'rte';
  const lus = [...doc.querySelectorAll(segments)].map((segment) => ({ segment, ligne:
    [...segment.querySelectorAll('trkpt, rtept')].flatMap((pt): Position[] => {
      const lon = Number.parseFloat(pt.getAttribute('lon') ?? '');
      const lat = Number.parseFloat(pt.getAttribute('lat') ?? '');
      // 85° : limite des cartes en projection Web Mercator.
      if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 85)) return [];
      const alt = Number.parseFloat(pt.querySelector('ele')?.textContent ?? '');
      if (Number.isFinite(alt)) altitudes.set(cle([lon, lat]), alt);
      return [[lon, lat]];
    }),
  }));
  const morceaux = chainerDansLOrdre(lus.map((x) => x.ligne), 500);
  if (!morceaux.length) throw new Error('Aucun tracé dans ce fichier.');
  const nom = doc.querySelector('trk > name, rte > name')?.textContent?.trim() || nomParDefaut;
  const hauteurs = (ligne: Position[]) => altitudesSures(ligne.map((p) => altitudes.get(cle(p)) ?? null));
  // Une pause coupe une trace en segments : raccordés, ils ne font qu'un tracé.
  const traces = [...new Set(lus.map(({ segment }) => (segments === 'rte' ? segment : segment.parentElement!)))];
  const troncons = traces.flatMap((trace, i): Troncon[] => {
    const titre = trace.querySelector(':scope > name')?.textContent?.trim() || (traces.length > 1 ? `${nomParDefaut}, tracé ${i + 1}` : nomParDefaut);
    const debut = Date.parse(trace.querySelector('trkpt > time')?.textContent ?? '');
    const parties = chainerDansLOrdre(lus.filter(({ segment }) => segment === trace || segment.parentElement === trace).map((x) => x.ligne), 500, true);
    return parties.map((ligne, k) => ({ nom: parties.length > 1 ? `${titre} (${k + 1})` : titre, ligne, altitudes: hauteurs(ligne), ...(Number.isFinite(debut) ? { debut } : {}) }));
  });
  const points = [...doc.querySelectorAll('gpx > wpt')].slice(0, MAX_REPERES).flatMap((pt) => {
    const [lon, lat] = [Number.parseFloat(pt.getAttribute('lon') ?? ''), Number.parseFloat(pt.getAttribute('lat') ?? '')];
    if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 85)) return [];
    if (pt.querySelector('src')?.textContent === LIEU_AJOUTE) return [];
    const lire = (balise: string) => pt.querySelector(balise)?.textContent?.trim() || undefined;
    const type = typeDepuisNom(lire('type'));
    const titre = lire('name') ?? '';
    // Un repère sans note porte le nom de son type : inutile de le répéter.
    return [{ position: [lon, lat] as Position, type, note: titre === lire('type') && type !== 'note' ? '' : titre }];
  });
  return { nom, source: 'gpx', morceaux, altitudes: hauteurs(morceaux[0]!), troncons, ...(points.length ? { points } : {}) };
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
