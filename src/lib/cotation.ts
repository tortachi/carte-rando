// Difficulté d'une journée et de la rando : l'effort et le terrain, le pire des deux.
import type { Difficulte } from '../types';
import { niveauMax, nomDelicat, partConnue } from './difficulte';
import { effort } from './effort';
import type { Etape } from './etapes';
import { PART_PAUSES } from './temps';

export const COTES = ['Facile', 'Modérée', 'Difficile', 'Très difficile'] as const;

export interface Cotation {
  /** Rang dans `COTES`. */
  cote: number;
  /** Ce qui l'explique, à lire tel quel. */
  raison: string;
}

/** Kilomètres-effort où commence chaque cote : 12 km à plat, ou 6 km et 600 m de montée, ne sont plus « faciles ». */
const SEUILS = [12, 20, 30];

export function coterEtape({ de, a, temps }: Pick<Etape, 'de' | 'a' | 'temps'>, difficulte: Difficulte | undefined): Cotation {
  const e = effort(temps);
  const parEffort = SEUILS.filter((s) => e >= s).length;
  // T1 et T2 n'ont pas de passage à eux : ils ne changent rien. Un gué ou un sentier peu visible se lit dans la liste.
  const durs = (difficulte?.passages ?? []).filter((p) => p.a > de && p.de < a).map((p) => ({
    p, cote: p.type === 'sentier' ? ((p.niveau ?? 0) >= 4 ? 3 : 2) : p.type === 'via' ? 3 : p.type === 'cable' || p.type === 'echelle' ? 2 : 0,
  }));
  const pire = durs.reduce<(typeof durs)[number] | null>((m, x) => (x.cote > (m?.cote ?? 0) ? x : m), null);
  const texteEffort = `effort de ${Math.round(e)} km à plat`;
  if (pire && pire.cote >= parEffort) return { cote: pire.cote, raison: `${nomDelicat(pire.p)}, ${texteEffort}` };
  return { cote: parEffort, raison: texteEffort };
}

export interface CotationRando extends Cotation {
  /** Rang du jour le plus dur, parmi toutes les étapes. */
  jour: number;
  heures: number;
  avecPauses: number;
}

/** Une rando vaut son jour le plus dur : une seule étape trop dure suffit à la gâcher. */
export function coterRando(etapes: Etape[], difficulte: Difficulte | undefined): CotationRando {
  const cotes = etapes.map((e, jour) => ({ ...(e.repos ? { cote: 0, raison: '' } : coterEtape(e, difficulte)), jour, effort: e.repos ? 0 : effort(e.temps) }));
  const { effort: _effort, ...pire } = cotes.reduce((m, x) => (x.cote > m.cote || (x.cote === m.cote && x.effort > m.effort) ? x : m));
  const heures = etapes.reduce((s, e) => s + e.temps.heures, 0);
  return { ...pire, heures, avecPauses: heures * (1 + PART_PAUSES) };
}

/** Le silence sur le terrain ne veut pas dire « facile ». */
export function direTerrain(difficulte: Difficulte | undefined, total: number): string {
  if (!difficulte) return 'Terrain pas encore lu : seul l’effort est compté.';
  const part = partConnue(difficulte, total);
  if (part > 0.97) return niveauMax(difficulte) ? 'Terrain renseigné sur tout le parcours.' : '';
  return `Terrain renseigné sur ${Math.round(part * 100)} % du parcours seulement : le reste peut être plus dur.`;
}
