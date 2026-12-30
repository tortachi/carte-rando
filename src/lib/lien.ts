// Partage d'un parcours par lien : le tracé, simplifié, est écrit dans l'adresse. Aucun serveur ne le reçoit.
import type { Position, Randonnee, Trace } from '../types';
import { longueur } from './geo';
import { chaine, date, invalide, LONGUEUR_MAX_M, POINTS_MAX, position } from './partage';

/** Au-delà, des messageries coupent l'adresse ou ne la rendent plus cliquable. */
const TAILLE_MAX = 6000;
/** Écart accepté avec le tracé d'origine, en mètres : le plus fin qui tient dans le lien. */
const ECARTS_M = [3, 6, 10, 15];
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const ECHELLE = 1e5; // environ un mètre
const CLE = '#rando=1&';

/** Garde les points qui comptent : aucun point retiré n'est à plus de `ecart` mètres du tracé rendu (Douglas-Peucker). */
export function simplifier(ligne: Position[], ecart: number): Position[] {
  const garde = new Uint8Array(ligne.length);
  garde[0] = garde[ligne.length - 1] = 1;
  const pile: [number, number][] = [[0, ligne.length - 1]];
  for (let bouts = pile.pop(); bouts; bouts = pile.pop()) {
    const [i, j] = bouts;
    const [lon, lat] = ligne[i]!;
    const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
    const bx = (ligne[j]![0] - lon) * kx;
    const by = (ligne[j]![1] - lat) * 110_574;
    const carre = bx * bx + by * by;
    let pire = ecart;
    let ou = -1;
    for (let k = i + 1; k < j; k++) {
      const x = (ligne[k]![0] - lon) * kx;
      const y = (ligne[k]![1] - lat) * 110_574;
      const t = carre ? Math.max(0, Math.min(1, (x * bx + y * by) / carre)) : 0;
      const loin = Math.hypot(x - t * bx, y - t * by);
      if (loin > pire) [pire, ou] = [loin, k];
    }
    if (ou > 0) {
      garde[ou] = 1;
      pile.push([i, ou], [ou, j]);
    }
  }
  return ligne.filter((_, k) => garde[k]);
}

/** Écarts d'un point au suivant, cinq bits par lettre : trois à cinq lettres par point. */
function coder(ligne: Position[]): string {
  let texte = '';
  let avant = [0, 0];
  for (const p of ligne) {
    const ici = p.map((v) => Math.round(v * ECHELLE));
    for (const axe of [0, 1]) {
      const e = ici[axe]! - avant[axe]!;
      let n = e < 0 ? -2 * e - 1 : 2 * e;
      for (; n >= 32; n = Math.floor(n / 32)) texte += ALPHABET[32 + (n % 32)];
      texte += ALPHABET[n];
    }
    avant = ici;
  }
  return texte;
}

function decoder(texte: string): Position[] {
  const nombres: number[] = [];
  let n = 0;
  let poids = 1;
  for (const lettre of texte) {
    const v = ALPHABET.indexOf(lettre);
    if (v < 0 || poids > 32 ** 5) invalide();
    n += (v % 32) * poids;
    poids *= 32;
    if (v >= 32) continue;
    nombres.push(n % 2 ? -(n + 1) / 2 : n / 2);
    n = 0;
    poids = 1;
  }
  // Lettres ou point en trop : le lien a été coupé.
  if (poids > 1 || nombres.length % 2 || nombres.length / 2 > POINTS_MAX) invalide();
  let [x, y] = [0, 0];
  const ligne: Position[] = [];
  for (let i = 0; i < nombres.length; i += 2) {
    x += nombres[i]!;
    y += nombres[i + 1]!;
    ligne.push(position([x / ECHELLE, y / ECHELLE]));
  }
  return ligne;
}

/** Rend null si le parcours est trop long pour un lien : il reste le fichier. `adresse` : celle de l'appli, sans « # ». */
export function ecrireLien(r: Pick<Randonnee, 'nom' | 'ligne' | 'depart' | 'gr'>, adresse: string): string | null {
  // La longueur à la fin du nom est remise à la réception.
  const champs = new URLSearchParams({ nom: r.nom.replace(/ \([\d\s,.]+ k?m\)$/, '').slice(0, 100) });
  if (r.gr) champs.set('gr', r.gr);
  if (r.depart) champs.set('depart', r.depart);
  for (const ecart of ECARTS_M) {
    const points = simplifier(r.ligne, ecart);
    // Nombre de points : un lien coupé juste entre deux points se voit aussi.
    const lien = `${adresse}${CLE}${champs}&n=${points.length}&t=${coder(points)}`;
    if (lien.length <= TAILLE_MAX) return lien;
  }
  return null;
}

export const LIEN_ABIME = 'Ce lien est incomplet : demandez à le recevoir de nouveau, ou par fichier.';
export const contientLien = (texte: string): boolean => texte.includes('#rando=');

/** Relit un lien reçu, seul ou dans un message. Tout est vérifié ; une erreur est levée s'il est abîmé ou coupé. */
export function lireLien(texte: string): Trace {
  const debut = texte.indexOf(CLE);
  if (debut < 0) invalide();
  const champs = new URLSearchParams(texte.slice(debut + CLE.length).split(/\s/)[0]);
  const ligne = decoder(champs.get('t') ?? '');
  const metres = longueur(ligne.length > 1 ? ligne : invalide());
  if (ligne.length !== Number(champs.get('n')) || !(metres > 0 && metres <= LONGUEUR_MAX_M)) invalide();
  const gr = champs.get('gr');
  const depart = champs.get('depart');
  return {
    nom: chaine(champs.get('nom') || 'Rando reçue').slice(0, 100),
    source: 'gpx',
    morceaux: [ligne],
    ...(gr && /^\d{1,3}$/.test(gr) ? { ref: `GR ${gr}` } : {}),
    ...(depart ? { depart: date(depart) } : {}),
  };
}
