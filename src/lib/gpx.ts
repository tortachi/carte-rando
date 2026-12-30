// Lecture et écriture des fichiers GPX.
import type { Position, Trace } from '../types';
import { chainerDansLOrdre, distance } from './geo';
import { MAX_REPERES, typeDepuisNom } from './reperes';

const cle = (p: Position): string => `${p[0]},${p[1]}`;

export function lireGpx(texte: string, nomParDefaut: string): Trace {
  const doc = new DOMParser().parseFromString(texte, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Fichier GPX illisible.');
  const altitudes = new Map<string, number>();
  // Certains logiciels écrivent le même parcours deux fois, en trace et en route : la trace suffit.
  const segments = doc.querySelector('trkseg trkpt') ? 'trkseg' : 'rte';
  const troncons = [...doc.querySelectorAll(segments)].map((segment) =>
    [...segment.querySelectorAll('trkpt, rtept')].flatMap((pt): Position[] => {
      const lon = Number.parseFloat(pt.getAttribute('lon') ?? '');
      const lat = Number.parseFloat(pt.getAttribute('lat') ?? '');
      // 85° : limite des cartes en projection Web Mercator.
      if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 85)) return [];
      const alt = Number.parseFloat(pt.querySelector('ele')?.textContent ?? '');
      if (Number.isFinite(alt)) altitudes.set(cle([lon, lat]), alt);
      return [[lon, lat]];
    }),
  );
  const morceaux = chainerDansLOrdre(troncons, 500);
  if (!morceaux.length) throw new Error('Aucun tracé dans ce fichier.');
  const nom = doc.querySelector('trk > name, rte > name')?.textContent?.trim() || nomParDefaut;
  const premier = morceaux[0]!.map((p) => altitudes.get(cle(p)) ?? null);
  // Zéro partout : le logiciel ne connaissait pas les altitudes. L'IGN les donnera.
  const couvert = premier.filter((a) => a !== null).length > premier.length * 0.9;
  const points = [...doc.querySelectorAll('gpx > wpt')].slice(0, MAX_REPERES).flatMap((pt) => {
    const [lon, lat] = [Number.parseFloat(pt.getAttribute('lon') ?? ''), Number.parseFloat(pt.getAttribute('lat') ?? '')];
    if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 85)) return [];
    const lire = (balise: string) => pt.querySelector(balise)?.textContent?.trim() || undefined;
    const type = typeDepuisNom(lire('type'));
    const titre = lire('name') ?? '';
    // Un repère sans note porte le nom de son type : inutile de le répéter.
    return [{ position: [lon, lat] as Position, type, note: titre === lire('type') && type !== 'note' ? '' : titre }];
  });
  return { nom, source: 'gpx', morceaux, altitudes: couvert && premier.some((a) => a) ? premier : undefined, ...(points.length ? { points } : {}) };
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

/** `dates` : l'heure de chaque point (ms), dans la même forme que `morceaux` ; `points` : endroits isolés, avec leur nom. */
export function ecrireGpx(nom: string, morceaux: Position[][], dates?: number[][], points: { position: Position; nom: string; type: string }[] = []): string {
  const point = ([lon, lat]: Position, t?: number) =>
    `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"${t === undefined ? '/>' : `><time>${new Date(t).toISOString()}</time></trkpt>`}`;
  const segments = morceaux
    .map((m, i) => `<trkseg>${m.map((p, j) => point(p, dates?.[i]?.[j])).join('')}</trkseg>`)
    .join('');
  const isoles = points.map(({ position: [lon, lat], nom: titre, type }) => `<wpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><name>${echapper(titre)}</name><type>${echapper(type)}</type></wpt>`).join('');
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
