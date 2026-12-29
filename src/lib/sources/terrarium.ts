// Altitudes du monde entier (Terrain Tiles, Mapzen, sur AWS), là où l'IGN n'en a pas. Moins fines : environ 30 m par point.
import type { Position } from '../../types';
import { interroger } from '../http';

const ADRESSE = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium';
export const COTE_TERRAIN = 256;
/** Les données d'origine ne sont pas plus fines : au-delà, on ne ferait que télécharger plus. */
export const ZOOM_TERRAIN = 12;
const GARDEES = 24;

/** Toile de dessin, dans la page comme dans un worker. */
export function creerToile(cote: number): { toile: OffscreenCanvas | HTMLCanvasElement; dessin: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D } {
  const toile = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(cote, cote) : Object.assign(document.createElement('canvas'), { width: cote, height: cote });
  const dessin = toile.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
  if (!dessin) throw new Error('Dessin impossible sur cet appareil.');
  return { toile, dessin };
}

export const decoder = (rvb: Uint8ClampedArray): Float32Array => {
  const altitudes = new Float32Array(rvb.length / 4);
  for (let i = 0; i < altitudes.length; i++) altitudes[i] = rvb[i * 4]! * 256 + rvb[i * 4 + 1]! + rvb[i * 4 + 2]! / 256 - 32768;
  return altitudes;
};

async function demander(z: number, x: number, y: number): Promise<Float32Array> {
  const r = await interroger(`${ADRESSE}/${z}/${x}/${y}.png`);
  if (!r.ok) throw new Error(`Altitudes : ${r.status}`);
  // Sans conversion de couleurs : chaque octet est une mesure.
  const image = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const { dessin } = creerToile(COTE_TERRAIN);
  dessin.drawImage(image, 0, 0);
  image.close();
  return decoder(dessin.getImageData(0, 0, COTE_TERRAIN, COTE_TERRAIN).data);
}

/** Garde les dernières demandes : les images voisines de la carte lisent le même terrain. */
export function memoire<T>(faire: (z: number, x: number, y: number) => Promise<T>, taille: number): (z: number, x: number, y: number) => Promise<T> {
  const vues = new Map<string, Promise<T>>();
  return (z, x, y) => {
    const cle = `${z}/${x}/${y}`;
    const p = vues.get(cle) ?? faire(z, x, y);
    vues.delete(cle);
    vues.set(cle, p);
    p.catch(() => vues.delete(cle));
    if (vues.size > taille) vues.delete(vues.keys().next().value!);
    return p;
  };
}
export const lireTerrain = memoire(demander, GARDEES);

/** Altitude interpolée dans une tuile, aux coordonnées `i`, `j` en points. */
export function interpoler(t: Float32Array, i: number, j: number): number {
  const borne = (v: number) => Math.min(COTE_TERRAIN - 1.001, Math.max(0, v));
  const [a, b] = [borne(i), borne(j)];
  const [x, y] = [Math.floor(a), Math.floor(b)];
  const [u, v] = [a - x, b - y];
  const k = y * COTE_TERRAIN + x;
  return (t[k]! * (1 - u) + t[k + 1]! * u) * (1 - v) + (t[k + COTE_TERRAIN]! * (1 - u) + t[k + COTE_TERRAIN + 1]! * u) * v;
}

/** Altitudes de plusieurs points. Le fond de la mer compte pour zéro. */
export async function altitudesMonde(points: Position[], z = ZOOM_TERRAIN): Promise<number[]> {
  const n = 2 ** z;
  const places = points.map(([lon, lat]) => {
    const r = (lat * Math.PI) / 180;
    const [x, y] = [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n];
    return { x: Math.floor(x), y: Math.floor(y), i: (x % 1) * COTE_TERRAIN - 0.5, j: (y % 1) * COTE_TERRAIN - 0.5 };
  });
  const tuiles = new Map<string, Float32Array>();
  // L'une après l'autre : peu de tuiles, et un service gratuit.
  for (const { x, y } of places) if (!tuiles.has(`${x}/${y}`)) tuiles.set(`${x}/${y}`, await lireTerrain(z, x, y));
  return places.map((p) => Math.max(0, interpoler(tuiles.get(`${p.x}/${p.y}`)!, p.i, p.j)));
}
