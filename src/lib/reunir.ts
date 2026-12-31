// Plusieurs tracés, d'un ou de plusieurs GPX, mis bout à bout en une seule rando.
import type { Position, Trace, Troncon } from '../types';
import { chainerDansLOrdre, distance } from './geo';
import { altitudesSures, heuresSures } from './gpx';
import { MAX_REPERES } from './reperes';

/** Un trou plus court se franchit tout droit : bruit du GPS, traversée d'une place. */
const TROU_M = 100;
/** Au-delà, ce n'est plus un oubli : on a pris le car, ou les tracés n'ont rien à voir. */
export const TROU_MAX_M = 15_000;
/** Retourner un tracé demande une vraie raison : sur une boucle, les deux bouts se valent. */
const GAIN_M = 100;

export interface Trou {
  metres: number;
  /** Rempli par un chemin de l'IGN ; sinon par une ligne droite. */
  chemin: boolean;
  apres: string;
}

/** Fichiers choisis ensemble : dans l'ordre où ils ont été marchés, sinon dans celui de leurs noms. */
export function rassembler(traces: Trace[]): Trace {
  const troncons = traces.flatMap((t) => t.troncons ?? []);
  const nombre = new Intl.Collator('fr', { numeric: true });
  if (troncons.every((t) => t.debut !== undefined)) troncons.sort((a, b) => a.debut! - b.debut!);
  else troncons.sort((a, b) => nombre.compare(a.nom, b.nom));
  const connues = new Map(troncons.flatMap((t) => t.ligne.map((p, i) => [p.join(), t.altitudes?.[i] ?? null] as const)));
  const heures = new Map(troncons.flatMap((t) => t.ligne.map((p, i) => [p, t.heures?.[i] ?? null] as const)));
  const morceaux = chainerDansLOrdre(troncons.map((t) => t.ligne), 500);
  const points = traces.flatMap((t) => t.points ?? []).slice(0, MAX_REPERES);
  return {
    nom: troncons[0]!.nom, source: 'gpx', morceaux, troncons,
    altitudes: altitudesSures(morceaux[0]!.map((p) => connues.get(p.join()) ?? null)),
    heures: heuresSures(morceaux[0]!.map((p) => heures.get(p) ?? null)),
    ...(points.length ? { points } : {}),
  };
}

const retourner = (t: Troncon): Troncon => ({ ...t, ligne: t.ligne.slice().reverse(), altitudes: t.altitudes?.slice().reverse(), heures: t.heures?.slice().reverse() });

/** Chaque tracé dans le sens qui prolonge le précédent. */
export function orienter(troncons: Troncon[]): Troncon[] {
  const [premier, second] = troncons;
  if (!premier || !second) return troncons;
  const versSecond = (p: Position) => Math.min(distance(p, second.ligne[0]!), distance(p, second.ligne.at(-1)!));
  const suite = [versSecond(premier.ligne[0]!) + GAIN_M < versSecond(premier.ligne.at(-1)!) ? retourner(premier) : premier];
  for (const t of troncons.slice(1)) {
    const fin = suite.at(-1)!.ligne.at(-1)!;
    suite.push(distance(fin, t.ligne.at(-1)!) + GAIN_M < distance(fin, t.ligne[0]!) ? retourner(t) : t);
  }
  return suite;
}

/** `chercherChemin` : le sentier entre deux points, s'il y en a un ; sans réponse, une ligne droite, signalée. */
export async function reunir(
  choisis: Troncon[],
  chercherChemin: (de: Position, a: Position, maxM: number) => Promise<Position[] | undefined>,
): Promise<{ ligne: Position[]; altitudes: (number | null)[] | undefined; heures: (number | null)[] | undefined; trous: Trou[] }> {
  const troncons = orienter(choisis);
  const loin = troncons.findIndex((t, i) => i > 0 && distance(troncons[i - 1]!.ligne.at(-1)!, t.ligne[0]!) > TROU_MAX_M);
  if (loin > 0) throw new RangeError(`« ${troncons[loin - 1]!.nom} » et « ${troncons[loin]!.nom} » sont à plus de ${TROU_MAX_M / 1000} km l’un de l’autre. Décochez l’un des deux, ou changez leur ordre.`);
  let ligne: Position[] = [];
  let altitudes: (number | null)[] = [];
  let heures: (number | null)[] = [];
  const trous: Trou[] = [];
  for (const t of troncons) {
    const fin = ligne.at(-1);
    const metres = fin ? distance(fin, t.ligne[0]!) : 0;
    if (fin && metres > TROU_M) {
      const chemin = await chercherChemin(fin, t.ligne[0]!, Math.max(1000, metres * 3)).catch(() => undefined);
      trous.push({ metres, chemin: Boolean(chemin), apres: troncons[troncons.indexOf(t) - 1]!.nom });
      ligne = ligne.concat(chemin ?? []);
      altitudes = altitudes.concat((chemin ?? []).map(() => null));
      heures = heures.concat((chemin ?? []).map(() => null));
    }
    ligne = ligne.concat(t.ligne);
    altitudes = altitudes.concat(t.altitudes ?? t.ligne.map(() => null));
    heures = heures.concat(t.heures ?? t.ligne.map(() => null));
  }
  return { ligne, altitudes: altitudesSures(altitudes), heures: heuresSures(heures), trous };
}
