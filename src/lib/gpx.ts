// Lecture et écriture des fichiers GPX.
import type { Position, Trace } from '../types';
import { chainerDansLOrdre } from './geo';

const cle = (p: Position): string => `${p[0]},${p[1]}`;

export function lireGpx(texte: string, nomParDefaut: string): Trace {
  const doc = new DOMParser().parseFromString(texte, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Fichier GPX illisible.');
  const altitudes = new Map<string, number>();
  const troncons = [...doc.querySelectorAll('trkseg, rte')].map((segment) =>
    [...segment.querySelectorAll('trkpt, rtept')].flatMap((pt): Position[] => {
      const lon = Number.parseFloat(pt.getAttribute('lon') ?? '');
      const lat = Number.parseFloat(pt.getAttribute('lat') ?? '');
      if (!(Math.abs(lon) <= 180 && Math.abs(lat) <= 90)) return [];
      const alt = Number.parseFloat(pt.querySelector('ele')?.textContent ?? '');
      if (Number.isFinite(alt)) altitudes.set(cle([lon, lat]), alt);
      return [[lon, lat]];
    }),
  );
  const morceaux = chainerDansLOrdre(troncons, 500);
  if (!morceaux.length) throw new Error('Aucun tracé dans ce fichier.');
  const nom = doc.querySelector('trk > name, rte > name')?.textContent?.trim() || nomParDefaut;
  const premier = morceaux[0]!.map((p) => altitudes.get(cle(p)) ?? null);
  const couvert = premier.filter((a) => a !== null).length > premier.length * 0.9;
  return { nom, source: 'gpx', morceaux, altitudes: couvert ? premier : undefined };
}

const echapper = (s: string): string =>
  s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);

export function ecrireGpx(nom: string, morceaux: Position[][]): string {
  const segments = morceaux
    .map((m) => `<trkseg>${m.map(([lon, lat]) => `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`).join('')}</trkseg>`)
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="carte-rando" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${echapper(nom)}</name>${segments}</trk></gpx>\n`;
}

export function telechargerFichier(nom: string, contenu: string): void {
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(new Blob([contenu], { type: 'application/gpx+xml' }));
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 5000);
}
