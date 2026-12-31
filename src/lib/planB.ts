// Plans B d'une étape : s'arrêter plus tôt, rejoindre une route, ou un chemin plus bas préparé d'avance.
import type { PlanB, PoiSurTrace, Randonnee, Reglages, Sortie } from '../types';
import { estCamping, type Etape } from './etapes';
import type { Detour } from './sources/contourner';
import { avecDetour, freinage, tempsRestant } from './temps';

export interface Replis {
  /** Où dormir ou s'abriter avant la fin prévue. */
  court?: { poi: PoiSurTrace; heures: number };
  /** La route la plus vite atteinte depuis l'étape. */
  route?: { sortie: Sortie; avant: number; heures: number };
  bas?: PlanB;
}

/** Trop près des bouts, l'étape n'est pas vraiment raccourcie. */
const BOUTS_M = 1500;
const MEME_M = 800;

export const planBas = (plans: PlanB[] | undefined, e: Pick<Etape, 'de' | 'a'>): PlanB | undefined =>
  plans?.find((p) => Math.abs(p.de - e.de) <= MEME_M && Math.abs(p.a - e.a) <= MEME_M);

export function replisEtape(rando: Randonnee, e: Etape, r: Reglages): Replis {
  const milieu = (e.de + e.a) / 2;
  const dedans = (d: number) => d > e.de + BOUTS_M && d < e.a - BOUTS_M;
  const poi = rando.pois.filter((p) => p.type === 'refuge' && dedans(p.d) && (r.tente || !estCamping(p))).sort((x, y) => Math.abs(x.d - milieu) - Math.abs(y.d - milieu))[0];
  const quitter = (s: Sortie) => s.metres / 1000 / r.vitesseKmh + s.plus / r.monteeMh + freinage(s.metres, s.moins, r);
  const sortie = (rando.sorties ?? []).filter((s) => dedans(s.d)).sort((x, y) => quitter(x) - quitter(y))[0];
  const bas = planBas(rando.plansB, e);
  return {
    ...(poi ? { court: { poi, heures: avecDetour(tempsRestant(rando.profil, e.de, poi.d, r), poi.ecart, r).heures } } : {}),
    ...(sortie ? { route: { sortie, avant: sortie.d - e.de, heures: quitter(sortie) } } : {}),
    ...(bas ? { bas } : {}),
  };
}

export const versPlanB = (d: Detour): PlanB => ({ de: d.de, a: d.a, ligne: d.ligne, metres: Math.round(d.metres), plus: Math.round(d.plus), heures: d.heures, haut: Math.round(d.haut!), hautPrevu: Math.round(d.avant.haut!) });
