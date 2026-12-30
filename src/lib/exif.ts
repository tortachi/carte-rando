// Date et position écrites par l'appareil photo dans un JPEG (EXIF). Tout le reste est ignoré.
import type { Position } from '../types';

export interface InfosPhoto {
  date?: number;
  position?: Position;
}

export function lireExif(tampon: ArrayBuffer): InfosPhoto {
  try {
    return analyser(new DataView(tampon));
  } catch {
    return {}; // fichier tronqué ou bizarre : la photo reste utilisable
  }
}

function analyser(v: DataView): InfosPhoto {
  if (v.getUint16(0) !== 0xffd8) return {};
  let i = 2;
  // Segments du JPEG, jusqu'à « Exif » ou au début de l'image.
  while (v.getUint8(i) === 0xff && v.getUint8(i + 1) !== 0xda) {
    if (v.getUint8(i + 1) === 0xe1 && v.getUint32(i + 4) === 0x45786966) return lireTiff(v, i + 10);
    i += 2 + v.getUint16(i + 2);
  }
  return {};
}

function lireTiff(v: DataView, base: number): InfosPhoto {
  const petit = v.getUint16(base) === 0x4949;
  const u16 = (o: number) => v.getUint16(base + o, petit);
  const u32 = (o: number) => v.getUint32(base + o, petit);
  /** Répertoire : étiquette → position de l'entrée. */
  const repertoire = (o: number) => new Map(Array.from({ length: u16(o) }, (_, k): [number, number] => [u16(o + 2 + k * 12), o + 2 + k * 12]));
  const texte = (e: number) => {
    const n = u32(e + 4);
    const o = n > 4 ? u32(e + 8) : e + 8;
    return Array.from({ length: Math.min(n, 64) }, (_, k) => String.fromCharCode(v.getUint8(base + o + k))).join('').replace(/\0.*$/, '');
  };
  const angle = (e: number) => {
    const o = u32(e + 8);
    const f = (k: number) => u32(o + k * 8) / (u32(o + k * 8 + 4) || 1);
    return f(0) + f(1) / 60 + f(2) / 3600;
  };

  const racine = repertoire(u32(4));
  const infos: InfosPhoto = {};
  const exif = racine.get(0x8769);
  if (exif !== undefined) {
    const e = repertoire(u32(exif + 8)).get(0x9003);
    const m = e === undefined ? null : /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(texte(e));
    if (m) {
      const [a, mo, j, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
      const date = new Date(a, mo - 1, j, h, mi, s).getTime();
      if (a > 1990) infos.date = date;
    }
  }
  const gps = racine.get(0x8825);
  if (gps !== undefined) {
    const g = repertoire(u32(gps + 8));
    const [sLat, lat, sLon, lon] = [1, 2, 3, 4].map((t) => g.get(t));
    if (sLat !== undefined && lat !== undefined && sLon !== undefined && lon !== undefined) {
      const p: Position = [angle(lon) * (texte(sLon) === 'W' ? -1 : 1), angle(lat) * (texte(sLat) === 'S' ? -1 : 1)];
      // Au-delà de 85°, hors des cartes. 0, 0 : valeur écrite par certains appareils quand ils ne savent pas.
      if (Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85 && (p[0] !== 0 || p[1] !== 0)) infos.position = p;
    }
  }
  return infos;
}
