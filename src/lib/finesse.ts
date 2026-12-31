// Images de carte plus fines que l'écran de base : nettes sur un téléphone, mais environ quatre fois plus lourdes.
import { getBlobByKey } from 'leaflet.offline';

const COTE = 256;

/** Vrai si des images fines se verraient, et si la personne n'a pas demandé d'économiser ses données. */
export function finesseUtile(): boolean {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  return window.devicePixelRatio >= 1.5 && !connection?.saveData;
}

/** Réglages d'une couche Leaflet. Fine : les images du niveau suivant, affichées deux fois plus petites. */
export const grain = (zoomMax: number, fin: boolean) =>
  fin ? { tileSize: COTE / 2, zoomOffset: 1, maxNativeZoom: zoomMax - 1 } : { tileSize: COTE, zoomOffset: 0, maxNativeZoom: zoomMax };

/** L'image du niveau d'avant qui contient celle-ci, et le quart à y prendre. */
export function parent(url: string): { url: string; i: number; j: number } | null {
  const lire = (nom: string) => Number(new RegExp(`[?&]${nom}=(\\d+)`).exec(url)?.[1] ?? NaN);
  const [z, x, y] = [lire('TILEMATRIX'), lire('TILECOL'), lire('TILEROW')];
  if (!(z >= 1) || Number.isNaN(x + y)) return null;
  const changer = (u: string, nom: string, v: number) => u.replace(new RegExp(`([?&]${nom}=)\\d+`), `$1${v}`);
  return { url: changer(changer(changer(url, 'TILEMATRIX', z - 1), 'TILECOL', x >> 1), 'TILEROW', y >> 1), i: x & 1, j: y & 1 };
}

/** À défaut d'une image fine, le quart agrandi de celle d'avant, si elle est sur le téléphone. */
export async function agrandirParent(url: string): Promise<Blob | null> {
  const p = parent(url);
  const image = p && (await getBlobByKey(p.url));
  if (!p || !image) return null;
  const bitmap = await createImageBitmap(image);
  const toile = Object.assign(document.createElement('canvas'), { width: COTE, height: COTE });
  const [l, h] = [bitmap.width / 2, bitmap.height / 2];
  toile.getContext('2d')?.drawImage(bitmap, p.i * l, p.j * h, l, h, 0, 0, COTE, COTE);
  bitmap.close();
  return new Promise((ok) => toile.toBlob(ok, 'image/png'));
}
