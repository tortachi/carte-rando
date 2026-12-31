// Relief du terrain autour du parcours (RGE ALTI, IGN), gardé sur le téléphone : vue 3D et ensoleillement.
import { interroger } from './http';
import type { Position } from '../types';
import { degresLat, degresLon, parLots } from './sources/bdtopo';
import { echantillonner } from './geo';
import { altitudesMonde, ZOOM_TERRAIN } from './sources/terrarium';
import { ignPossible } from './territoires';

/** Fin près du tracé (environ 35 m par point), large au loin (150 m) pour l'horizon. */
const NIVEAUX = [{ z: 11, marge: 3000 }, { z: 9, marge: 20_000 }];
/** Pour la vue 3D seulement : 10 m par point au bord du tracé. Les calculs de pente et de soleil sont réglés sur les niveaux ci-dessus. */
const FIN = { z: 13, marge: 500 };
const COTE = 256;
const INCONNU = 0xffff;

/** Une tuile couvre 180° / 2^z ; la rangée 0 est au pôle Nord. */
const degres = (z: number): number => 180 / 2 ** z;
const cle = (z: number, x: number, y: number): string => `${z}/${x}/${y}`;

export const tuilesRelief = (ligne: Position[]): string[] => tuilesAux(NIVEAUX, ligne);
export const tuilesReliefFin = (ligne: Position[]): string[] => tuilesAux([FIN], ligne);

function tuilesAux(niveaux: { z: number; marge: number }[], ligne: Position[]): string[] {
  const vues = new Set<string>();
  for (const { z, marge } of niveaux) {
    const t = degres(z);
    for (const [lon, lat] of echantillonner(ligne, Math.min(1000, marge))) {
      const dx = degresLon(marge, lat);
      const dy = degresLat(marge);
      for (let x = Math.floor((lon - dx + 180) / t); x <= Math.floor((lon + dx + 180) / t); x++)
        for (let y = Math.floor((90 - lat - dy) / t); y <= Math.floor((90 - lat + dy) / t); y++) vues.add(cle(z, x, y));
    }
  }
  return [...vues];
}

/** Décimètres au-dessus de -500 m, sur 16 bits : deux fois moins de place que le format de l'IGN. */
export function compacter(altitudes: Float32Array): Uint16Array {
  return Uint16Array.from(altitudes, (a) => (a > -500 && a < 6000 ? Math.round((a + 500) * 10) : INCONNU));
}

/** Remplit les trous de l'IGN (étranger, mer) avec les altitudes mondiales. */
async function completer(k: string, t: Uint16Array): Promise<Uint16Array> {
  const [z, x, y] = k.split('/').map(Number) as [number, number, number];
  const trous = [...t.keys()].filter((i) => t[i] === INCONNU);
  if (!trous.length) return t;
  const cote = degres(z);
  const points = trous.map((i): Position => [x * cote - 180 + (((i % COTE) + 0.5) / COTE) * cote, 90 - y * cote - ((Math.floor(i / COTE) + 0.5) / COTE) * cote]);
  let altitudes: number[];
  try {
    altitudes = await altitudesMonde(points, Math.min(ZOOM_TERRAIN, z + 1));
  } catch (e) {
    // Un bout de mer ou d'étranger ne prive pas du relief français.
    if (trous.length < t.length) return t;
    throw e;
  }
  trous.forEach((i, n) => {
    t[i] = compacter(Float32Array.of(altitudes[n]!))[0]!;
  });
  return t;
}

export async function demanderRelief(k: string): Promise<Uint16Array> {
  const [z, x, y] = k.split('/');
  const cote = degres(Number(z));
  if (!ignPossible([(Number(x) + 0.5) * cote - 180, 90 - (Number(y) + 0.5) * cote])) return completer(k, new Uint16Array(COTE * COTE).fill(INCONNU));
  const q = new URLSearchParams({
    SERVICE: 'WMTS', REQUEST: 'GetTile', VERSION: '1.0.0', LAYER: 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES', STYLE: 'normal',
    TILEMATRIXSET: 'WGS84G', FORMAT: 'image/x-bil;bits=32', TILEMATRIX: z!, TILECOL: x!, TILEROW: y!,
  });
  const r = await interroger(`https://data.geopf.fr/wmts?${q}`);
  // Hors de la couverture de l'IGN (étranger, mer) : rien à attendre d'un nouvel essai.
  if (r.status === 400 || r.status === 404) return completer(k, new Uint16Array(COTE * COTE).fill(INCONNU));
  if (!r.ok) throw new Error(`Relief IGN : ${r.status}`);
  const octets = await r.arrayBuffer();
  if (octets.byteLength !== COTE * COTE * 4) throw new Error('Relief IGN illisible.');
  return completer(k, compacter(new Float32Array(octets)));
}

/** Complète le relief manquant ; les tuiles déjà gardées ne sont pas redemandées. */
export async function telechargerRelief(
  ligne: Position[],
  presente: (k: string) => Promise<boolean>,
  enregistrer: (k: string, t: Uint16Array) => Promise<void>,
): Promise<void> {
  await parLots(tuilesRelief(ligne), async (k) => {
    if (!(await presente(k))) await enregistrer(k, await demanderRelief(k));
  });
}

export class Relief {
  private niveaux = NIVEAUX;
  constructor(private tuiles: Map<string, Uint16Array>) {}

  /** Ajoute un morceau de relief fin, qui passe alors avant les autres. */
  affiner(k: string, t: Uint16Array): void {
    this.tuiles.set(k, t);
    this.niveaux = [FIN, ...NIVEAUX];
  }

  private pixel(z: number, i: number, j: number): number | null {
    const v = this.tuiles.get(cle(z, Math.floor(i / COTE), Math.floor(j / COTE)))?.[(j % COTE) * COTE + (i % COTE)];
    return v === undefined || v === INCONNU ? null : v / 10 - 500;
  }

  /** Altitude interpolée entre quatre points, au niveau le plus fin disponible. */
  altitude([lon, lat]: Position): number | null {
    for (const { z } of this.niveaux) {
      const parDegre = COTE / degres(z);
      const x = (lon + 180) * parDegre - 0.5;
      const y = (90 - lat) * parDegre - 0.5;
      const i = Math.floor(x);
      const j = Math.floor(y);
      const [a, b, c, d] = [this.pixel(z, i, j), this.pixel(z, i + 1, j), this.pixel(z, i, j + 1), this.pixel(z, i + 1, j + 1)];
      if (a === null || b === null || c === null || d === null) continue;
      const [u, v] = [x - i, y - j];
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    }
    return null;
  }
}

/** Morceaux de relief fin que touche une image de la carte (projection Mercator). */
export function finsSous({ z, x, y }: { z: number; x: number; y: number }): string[] {
  const n = 2 ** z;
  const t = degres(FIN.z);
  const lat = (r: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * r) / n))) * 180) / Math.PI;
  const cles: string[] = [];
  for (let i = Math.floor(((x / n) * 360) / t); i <= Math.floor((((x + 1) / n) * 360) / t); i++)
    for (let j = Math.floor((90 - lat(y)) / t); j <= Math.floor((90 - lat(y + 1)) / t); j++) cles.push(cle(FIN.z, i, j));
  return cles;
}
