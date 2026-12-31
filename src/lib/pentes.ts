// Pentes raides sur le parcours ou au-dessus, d'après le relief gardé. Aide à la préparation, pas un avis sur le risque.
import type { Pente, Pentes, Position } from '../types';
import { cumul, echantillonner } from './geo';
import type { Relief } from './relief';

const RAD = Math.PI / 180;
/** Le relief, à un point tous les 35 m, adoucit les pentes : 28° ici valent environ 30° sur le terrain. */
const RAIDE = 28;
const PAS_RELIEF = 35;
/** Une pente raide domine le parcours si on la voit d'en bas à plus de 25° au-dessus de l'horizontale : au-delà, une coulée s'arrête d'ordinaire avant. */
const TAN_PORTEE = Math.tan(25 * RAD);
const PORTEE_M = 600;
const PAS_M = 40;
const DIRECTIONS = 16;
/** Deux passages séparés de moins que cela n'en font qu'un. */
const RACCORD_M = 150;

const decaler = ([lon, lat]: Position, est: number, nord: number): Position => [lon + est / (111_320 * Math.cos(lat * RAD)), lat + nord / 111_320];

/** Inclinaison en degrés, et direction vers laquelle descend la pente ; null sans relief connu. */
export function inclinaison(relief: Relief, p: Position): { degres: number; versant: number } | null {
  const [e, o, n, s] = [decaler(p, PAS_RELIEF, 0), decaler(p, -PAS_RELIEF, 0), decaler(p, 0, PAS_RELIEF), decaler(p, 0, -PAS_RELIEF)].map((q) => relief.altitude(q));
  if (e == null || o == null || n == null || s == null) return null;
  const [dx, dy] = [(e - o) / (2 * PAS_RELIEF), (n - s) / (2 * PAS_RELIEF)];
  return { degres: Math.atan(Math.hypot(dx, dy)) / RAD, versant: (Math.atan2(-dx, -dy) / RAD + 360) % 360 };
}

/** Pente raide la plus forte au-dessus de `p`, sans crête ni replat descendant entre les deux. */
function auDessus(relief: Relief, p: Position, sol: number): { degres: number; versant: number } | null {
  let pire: { degres: number; versant: number } | null = null;
  for (let k = 0; k < DIRECTIONS; k++) {
    const [sin, cos] = [Math.sin((k * 2 * Math.PI) / DIRECTIONS), Math.cos((k * 2 * Math.PI) / DIRECTIONS)];
    let haut = sol;
    for (let m = PAS_M; m <= PORTEE_M; m += PAS_M) {
      const q = decaler(p, m * sin, m * cos);
      const alt = relief.altitude(q);
      if (alt === null || alt < haut - 5) break;
      haut = Math.max(haut, alt);
      if ((alt - sol) / m < TAN_PORTEE) continue;
      const i = inclinaison(relief, q);
      if (i && i.degres >= RAIDE && (!pire || i.degres > pire.degres)) pire = i;
    }
  }
  return pire;
}

export async function chercherPentes(relief: Relief, ligne: Position[]): Promise<Pentes> {
  const points = echantillonner(ligne, 50);
  const d = cumul(points);
  const total = cumul(ligne).at(-1) ?? 0;
  const facteur = total / (d.at(-1) || 1);
  const passages: Pente[] = [];
  let connus = 0;
  for (const [i, p] of points.entries()) {
    // Laisse l'écran répondre pendant le calcul d'un long parcours.
    if (i % 60 === 59) await new Promise((ok) => setTimeout(ok));
    const sol = relief.altitude(p);
    const ici = inclinaison(relief, p);
    if (sol === null || !ici) continue;
    connus++;
    const sur = ici.degres >= RAIDE;
    const pente = sur ? ici : auDessus(relief, p, sol);
    if (!pente) continue;
    // Chaque point vaut pour la moitié du chemin jusqu'à ses voisins.
    const x = d[i]! * facteur;
    const [de, a] = [Math.max(0, x - 25), Math.min(total, x + 25)];
    const type = sur ? 'sur' : 'dessous';
    const avant = passages.findLast((q) => q.type === type);
    if (avant && de - avant.a < RACCORD_M && avant === passages.at(-1)) {
      avant.a = a;
      if (pente.degres > avant.degres) Object.assign(avant, { degres: Math.round(pente.degres), versant: Math.round(pente.versant) });
    } else {
      passages.push({ type, de: Math.max(de, passages.at(-1)?.a ?? 0), a, degres: Math.round(pente.degres), versant: Math.round(pente.versant) });
    }
  }
  return { passages, couverture: points.length ? connus / points.length : 0 };
}

const VERSANTS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
/** « au nord-est », « à l’ouest » : où aller, dit en marchant. */
export const versOu = (azimut: number): string => `${/^[eo]/.test(nomVersant(azimut)) ? 'à l’' : 'au '}${nomVersant(azimut)}`;
export const nomVersant = (azimut: number): string => VERSANTS[Math.round(azimut / 45) % 8]!;

export const longueurPentes = (p: Pentes, type: Pente['type']): number => p.passages.reduce((s, x) => s + (x.type === type ? x.a - x.de : 0), 0);

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
export const decrirePente = (p: Pente): string =>
  `km ${km(p.de)} à ${km(p.a)} · ${p.type === 'sur' ? 'terrain raide' : 'sous une pente raide'}, jusqu’à ${p.degres}° environ, versant ${nomVersant(p.versant)}`;
