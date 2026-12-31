// Carnet de rando : photos placées sur la trace et résumé de chaque journée marchée.
import type { PointProfil, Position, Randonnee } from '../types';
import { aujourdHui, formaterJour } from './dates';
import type { Photo, PointJournal } from './db';
import type { PointRelie } from './relier';
import { distance } from './geo';
import { couperTrace } from './gpx';
import { altitudeA, denivele, formaterDistance, formaterDuree, formaterHeure } from './temps';

const PROCHE_MS = 600_000;
const PAUSE_MS = 180_000;

/** Où l'on était à cette heure-là, d'après la trace réelle ; undefined à plus de 10 minutes d'un point. */
export function positionALHeure(points: PointJournal[], date: number): Position | undefined {
  let proche: PointJournal | undefined;
  for (const p of points) if (!proche || Math.abs(p.date - date) < Math.abs(proche.date - date)) proche = p;
  return proche && Math.abs(proche.date - date) <= PROCHE_MS ? proche.position : undefined;
}

export interface Journee {
  date: string;
  metres: number;
  plus: number;
  /** Heures de marche ; pauses comprises si `pauses`. */
  heures: number;
  /** Le GPS n'était allumé que de temps en temps : les pauses entre deux positions ne se voient pas. */
  pauses?: true;
  debut: number;
  fin: number;
}

export function journees(points: PointRelie[], profil: PointProfil[]): Journee[] {
  const parJour = new Map<string, PointRelie[]>();
  for (const p of points) {
    const jour = aujourdHui(new Date(p.date));
    const liste = parJour.get(jour);
    if (liste) liste.push(p);
    else parJour.set(jour, [p]);
  }
  return [...parJour].filter(([, l]) => l.length > 1).map(([date, liste]) => {
    let metres = 0;
    let ms = 0;
    let deduits = 0;
    for (const m of couperTrace(liste)) {
      m.forEach((p, i) => {
        const avant = m[i - 1];
        if (!avant) return;
        const pas = distance(avant.position, p.position);
        metres += pas;
        if (p.deduit) deduits += pas;
        if (p.deduit || p.date - avant.date <= PAUSE_MS) ms += p.date - avant.date;
      });
    }
    return {
      date, metres, heures: ms / 3_600_000, ...(deduits > 0.1 * metres ? { pauses: true as const } : {}),
      plus: denivele(liste.map((p) => (p.d === undefined ? null : altitudeA(profil, p.d)))).plus,
      debut: liste[0]!.date, fin: liste.at(-1)!.date,
    };
  });
}

export const resumer = (j: Journee): string =>
  `${formaterDistance(j.metres)} · + ${j.plus} m · ${formaterDuree(j.heures)} ${j.pauses ? 'pauses comprises' : 'de marche'}, de ${formaterHeure(new Date(j.debut))} à ${formaterHeure(new Date(j.fin))}`;

export type PhotoSansImage = Omit<Photo, 'image'>;

/** Jours du carnet : ceux où l'on a marché et ceux où l'on a pris des photos. */
export function pages<P extends PhotoSansImage>(jours: Journee[], photos: P[]): { date: string; journee: Journee | undefined; photos: P[] }[] {
  const dates = new Set([...jours.map((j) => j.date), ...photos.map((p) => aujourdHui(new Date(p.date)))]);
  return [...dates].sort().map((date) => ({
    date,
    journee: jours.find((j) => j.date === date),
    photos: photos.filter((p) => aujourdHui(new Date(p.date)) === date).sort((a, b) => a.date - b.date),
  }));
}

const echapper = (s: string): string => s.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);

/** Dessin du parcours, avec un point par photo. */
function dessin(ligne: Position[], photos: Position[]): string {
  const k = Math.cos((ligne[0]![1] * Math.PI) / 180);
  const xy = ([lon, lat]: Position): [number, number] => [lon * k, -lat];
  const p = ligne.map(xy);
  const [x0, y0, x1, y1] = p.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const e = 560 / Math.max(x1 - x0, y1 - y0, 1e-6);
  const pt = ([x, y]: [number, number]) => `${((x - x0) * e + 20).toFixed(1)},${((y - y0) * e + 20).toFixed(1)}`;
  const ronds = photos.map((q) => pt(xy(q)).split(',')).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6"/>`).join('');
  return `<svg viewBox="0 0 ${((x1 - x0) * e + 40).toFixed(0)} ${((y1 - y0) * e + 40).toFixed(0)}"><polyline points="${p.map(pt).join(' ')}"/>${ronds}</svg>`;
}

/** Page web autonome : elle s'ouvre partout, sans l'appli ni réseau. */
export function pageCarnet(rando: Randonnee, jours: Journee[], photos: (PhotoSansImage & { adresse: string })[]): string {
  const corps = pages(jours, photos).map((p) => `<h2>${echapper(formaterJour(p.date))} ${p.date.slice(0, 4)}</h2>${p.journee ? `<p>${echapper(resumer(p.journee))}</p>` : ''}${p.photos
    .map((f) => `<figure><img src="${echapper(f.adresse)}" alt="${echapper(f.legende || 'Photo de la rando')}"><figcaption>${echapper([f.legende, formaterHeure(new Date(f.date)), f.d === undefined ? '' : `km ${(f.d / 1000).toFixed(1).replace('.', ',')}`].filter(Boolean).join(' · '))}</figcaption></figure>`)
    .join('')}`).join('');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${echapper(rando.nom)}</title><style>body{max-width:760px;margin:0 auto;padding:16px;font:17px/1.5 system-ui,sans-serif;color:#17251f}figure{margin:16px 0}img{width:100%;border-radius:8px}figcaption{color:#55655d}svg{width:100%;max-height:420px}polyline{fill:none;stroke:#b4235a;stroke-width:4}circle{fill:#1f5c45;stroke:#fff;stroke-width:2}</style></head><body><h1>${echapper(rando.nom)}</h1>${dessin(rando.ligne, photos.flatMap((p) => (p.position ? [p.position] : [])))}${corps}</body></html>`;
}
