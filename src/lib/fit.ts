// Lecture des fichiers FIT (montres Garmin, Coros, Suunto…) : positions, altitudes, heure et points du parcours.
import type { Position, Trace } from '../types';
import { MAX_REPERES } from './reperes';
import { surCarte, versTrace } from './gpx';

const [MSG_ENREGISTREMENT, MSG_PARCOURS, MSG_POINT] = [20, 31, 32];
/** Le temps FIT commence le 31 décembre 1989. */
const EPOQUE_S = 631_065_600;
const enDegres = (demiCercles: number): number => (demiCercles * 180) / 2 ** 31;

interface Champ { num: number; taille: number }
interface Modele { message: number; petitBoutiste: boolean; champs: Champ[]; total: number }
type Valeurs = Map<number, DataView>;

/** Entier de 1, 2 ou 4 octets ; null s'il vaut le « rien » de son type. */
function entier(v: DataView | undefined, petit: boolean, signe = false): number | null {
  if (!v) return null;
  if (v.byteLength === 4) {
    const n = signe ? v.getInt32(0, petit) : v.getUint32(0, petit);
    return n === (signe ? 0x7fffffff : 0xffffffff) ? null : n;
  }
  if (v.byteLength === 2) {
    const n = v.getUint16(0, petit);
    return n === 0xffff ? null : n;
  }
  return v.byteLength === 1 && v.getUint8(0) !== 0xff ? v.getUint8(0) : null;
}
const texte = (v: DataView | undefined): string =>
  v ? new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)).split('\0')[0]!.trim() : '';

export const estFit = (o: Uint8Array): boolean => o.length > 12 && String.fromCharCode(...o.subarray(8, 12)) === '.FIT';

/** Suit les messages du fichier ; coupé en route (montre éteinte), il donne ce qu'il contient. */
function parcourir(octets: Uint8Array, lire: (message: number, v: Valeurs, petit: boolean) => void): void {
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  const modeles = new Map<number, Modele>();
  let i = vue.getUint8(0);
  const fin = Math.min(octets.length, i + vue.getUint32(4, true));
  while (i < fin) {
    const entete = vue.getUint8(i++);
    // Bit 7 : en-tête court, l'heure est dedans et le modèle sur deux bits.
    const local = entete & 0x80 ? (entete >> 5) & 3 : entete & 15;
    if (!(entete & 0x80) && entete & 0x40) {
      if (i + 5 > fin) return;
      const petitBoutiste = vue.getUint8(i + 1) === 0;
      const message = vue.getUint16(i + 2, petitBoutiste);
      const lireChamps = (): Champ[] => {
        const n = vue.getUint8(i++);
        const liste = Array.from({ length: n }, (_, k) => ({ num: vue.getUint8(i + 3 * k), taille: vue.getUint8(i + 3 * k + 1) }));
        i += 3 * n;
        return liste;
      };
      i += 4;
      const champs = lireChamps();
      // Champs des applis tierces : à sauter, mais leur place compte.
      const autres = entete & 0x20 ? lireChamps() : [];
      modeles.set(local, { message, petitBoutiste, champs, total: [...champs, ...autres].reduce((s, c) => s + c.taille, 0) });
      continue;
    }
    const modele = modeles.get(local);
    if (!modele || i + modele.total > fin) return;
    if ([MSG_ENREGISTREMENT, MSG_PARCOURS, MSG_POINT].includes(modele.message)) {
      const valeurs: Valeurs = new Map();
      let k = i;
      for (const c of modele.champs) {
        valeurs.set(c.num, new DataView(octets.buffer, octets.byteOffset + k, c.taille));
        k += c.taille;
      }
      lire(modele.message, valeurs, modele.petitBoutiste);
    }
    i += modele.total;
  }
}

/** Points d'un parcours Garmin gardés comme repères ; les « tournez à gauche » n'apprendraient rien. */
const TYPES_POINT: Record<number, 'note' | 'eau' | 'danger'> = { 0: 'note', 1: 'note', 2: 'note', 3: 'eau', 4: 'note', 5: 'danger', 9: 'note' };

export function lireFit(octets: Uint8Array, nomParDefaut: string): Trace {
  const segment: { p: Position; alt: number | null; t: number | null }[] = [];
  const points: NonNullable<Trace['points']> = [];
  let debut: number | undefined;
  let nom: string | undefined;
  const position = (v: Valeurs, lat: number, lon: number, petit: boolean): Position | null => {
    const [y, x] = [entier(v.get(lat), petit, true), entier(v.get(lon), petit, true)];
    // Sans signal, la montre écrit « rien », ou zéro partout.
    if (y === null || x === null || (!x && !y)) return null;
    const p: Position = [enDegres(x), enDegres(y)];
    return surCarte(p) ? p : null;
  };
  try {
    parcourir(octets, (message, v, petit) => {
      if (message === MSG_PARCOURS) nom = texte(v.get(5)) || undefined;
      else if (message === MSG_POINT) {
        const p = position(v, 2, 3, petit);
        const type = TYPES_POINT[entier(v.get(5), petit) ?? 0];
        if (p && type && points.length < MAX_REPERES) points.push({ position: p, type, note: texte(v.get(6)) });
      } else {
        const p = position(v, 0, 1, petit);
        if (!p) return;
        const heure = entier(v.get(253), petit);
        if (debut === undefined && heure !== null) debut = (heure + EPOQUE_S) * 1000;
        const alt = entier(v.get(78), petit) ?? entier(v.get(2), petit);
        segment.push({ p, alt: alt === null ? null : alt / 5 - 500, t: heure === null ? null : (heure + EPOQUE_S) * 1000 });
      }
    });
  } catch (e) {
    if (!(e instanceof RangeError)) throw e; // lecture au-delà de la fin : fichier coupé, on garde le début
  }
  return versTrace([{ nom, debut, segments: [segment] }], nomParDefaut, points);
}
