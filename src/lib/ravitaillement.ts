// Où acheter à manger ou prendre un repas : regroupement par village, longs trajets sans commerce, horaires en français.
import type { Commerce } from '../types';

export const SIGNES: Record<Commerce['type'], string> = { courses: '🛒', pain: '🥖', repas: '🍽️' };

/** Deux commerces plus proches que cela, le long du parcours, sont dans le même village. */
const MEME_VILLAGE_M = 1500;

export interface Halte {
  de: number;
  a: number;
  commerces: Commerce[];
}

export function haltes(commerces: Commerce[]): Halte[] {
  const sortie: Halte[] = [];
  for (const c of [...commerces].sort((a, b) => a.d - b.d)) {
    const h = sortie.at(-1);
    if (h && c.d - h.a <= MEME_VILLAGE_M) {
      h.a = c.d;
      h.commerces.push(c);
    } else sortie.push({ de: c.d, a: c.d, commerces: [c] });
  }
  const ordre = { courses: 0, pain: 1, repas: 2 };
  for (const h of sortie) h.commerces.sort((a, b) => ordre[a.type] - ordre[b.type] || a.ecart - b.ecart);
  return sortie;
}

/** Plus long trajet sans magasin ni boulangerie connus : de quoi prévoir ce qu'il faut porter. */
export function plusLongSansCourses(commerces: Commerce[], total: number): { de: number; a: number } {
  const points = [0, ...commerces.filter((c) => c.type !== 'repas').map((c) => c.d).sort((a, b) => a - b), total];
  let pire = { de: 0, a: 0 };
  points.slice(1).forEach((a, i) => {
    if (a - points[i]! > pire.a - pire.de) pire = { de: points[i]!, a };
  });
  return pire;
}

const MOTS: Record<string, string> = {
  Mo: 'lu', Tu: 'ma', We: 'me', Th: 'je', Fr: 've', Sa: 'sa', Su: 'di', PH: 'fériés', SH: 'vacances scolaires', off: 'fermé', closed: 'fermé',
  Jan: 'janv.', Feb: 'févr.', Mar: 'mars', Apr: 'avril', May: 'mai', Jun: 'juin', Jul: 'juil.', Aug: 'août', Sep: 'sept.', Oct: 'oct.', Nov: 'nov.', Dec: 'déc.',
};

/** « Tu-Fr 16:00-19:30; Su off » → « ma-ve 16h-19h30 ; di fermé ». */
export const direHoraires = (h: string): string => {
  if (h.trim() === '24/7') return 'toujours ouvert';
  return h
    .replace(/\b[A-Za-z]+\b/g, (m) => MOTS[m] ?? m)
    .replace(/\b0?(\d{1,2}):(\d{2})/g, (_, a: string, b: string) => `${a}h${b === '00' ? '' : b}`)
    .replace(/\s*;\s*/g, ' ; ').replace(/,(?=\S)/g, ', ');
};
