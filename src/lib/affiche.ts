// Image à partager : le tracé, son profil et ses chiffres, sans fond de carte.
import type { Position, Randonnee, Reglages } from '../types';
import { longueur } from './geo';
import { formaterDistance, formaterDuree, tempsRestant } from './temps';

/** Points du tracé dans un cadre, sans le déformer : un degré de longitude est plus court qu'un degré de latitude. */
export function dansCadre(ligne: Position[], x: number, y: number, l: number, h: number): [number, number][] {
  const k = Math.cos((ligne[0]![1] * Math.PI) / 180);
  const pts = ligne.map(([lon, lat]) => [lon * k, -lat] as const);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [a, b] of pts) [x0, y0, x1, y1] = [Math.min(x0, a), Math.min(y0, b), Math.max(x1, a), Math.max(y1, b)];
  const e = Math.min(l / (x1 - x0 || 1e-9), h / (y1 - y0 || 1e-9));
  return pts.map(([a, b]) => [x + l / 2 + (a - (x0 + x1) / 2) * e, y + h / 2 + (b - (y0 + y1) / 2) * e]);
}

export async function dessinerAffiche(rando: Randonnee, reglages: Reglages): Promise<Blob> {
  const L = 1080;
  const H = 1350;
  const toile = document.createElement('canvas');
  [toile.width, toile.height] = [L, H];
  const c = toile.getContext('2d');
  if (!c) throw new Error('canvas');
  c.fillStyle = '#f3f7f2';
  c.fillRect(0, 0, L, H);
  c.fillStyle = '#17251f';
  let taille = 68;
  const police = (t: number, gras = 700) => `${gras} ${t}px system-ui, sans-serif`;
  c.font = police(taille);
  while (taille > 34 && c.measureText(rando.nom).width > L - 120) c.font = police(--taille);
  c.fillText(rando.nom, 60, 120, L - 120);
  const total = longueur(rando.ligne);
  const t = tempsRestant(rando.profil, 0, total, reglages);
  c.fillStyle = '#55655d';
  c.font = police(38, 500);
  c.fillText([formaterDistance(total), t.reliefConnu && `+ ${t.plus} m`, t.reliefConnu && `− ${t.moins} m`, formaterDuree(t.heures)].filter(Boolean).join('   '), 60, 185, L - 120);

  const tracer = (pts: [number, number][]) => {
    c.beginPath();
    pts.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
  };
  const pts = dansCadre(rando.ligne, 90, 250, L - 180, 740);
  c.lineJoin = c.lineCap = 'round';
  tracer(pts);
  c.strokeStyle = '#fff';
  c.lineWidth = 20;
  c.stroke();
  c.strokeStyle = '#d6202b';
  c.lineWidth = 9;
  c.stroke();
  for (const [p, couleur] of [[pts.at(-1)!, '#17251f'], [pts[0]!, '#1f5c45']] as const) {
    c.beginPath();
    c.arc(p[0], p[1], 15, 0, 7);
    c.fillStyle = couleur;
    c.fill();
    c.strokeStyle = '#fff';
    c.lineWidth = 5;
    c.stroke();
  }
  const profil = rando.profil.filter((p): p is { d: number; alt: number } => p.alt !== null);
  if (profil.length > 1) {
    const alts = profil.map((p) => p.alt);
    const [bas, haut] = [alts.reduce((a, b) => Math.min(a, b)), alts.reduce((a, b) => Math.max(a, b))];
    const [y0, h, fin] = [1260, 180, profil.at(-1)!.d || 1];
    tracer([[60, y0], ...profil.map((p): [number, number] => [60 + (p.d / fin) * (L - 120), y0 - 12 - ((p.alt - bas) / (haut - bas || 1)) * h]), [L - 60, y0]]);
    c.closePath();
    c.fillStyle = '#1f5c45';
    c.fill();
    c.fillStyle = '#55655d';
    c.font = police(28, 500);
    c.fillText(`${Math.round(bas)} m à ${Math.round(haut)} m`, 60, 1310);
  }
  return new Promise((oui, non) => toile.toBlob((b) => (b ? oui(b) : non(new Error('image'))), 'image/png'));
}
