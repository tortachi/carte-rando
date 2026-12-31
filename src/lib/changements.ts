// « Ce qui a changé » : compare météo, alertes et rivières à ce qu'on avait lu au dernier contrôle.
import type { Randonnee } from '../types';
import { formaterJour } from './dates';
import type { Etape } from './etapes';
import { aSurveiller, decrireTemps } from './meteo';
import { tendance, aCraindre } from './rivieres';

export interface Photographie {
  le: number;
  /** Par sujet : son nom, et ce qu'on en savait. */
  sujets: Record<string, { nom: string; texte: string }>;
}
export interface Changement { nom: string; avant: string; apres: string }

interface Avis { id: string; titre: string; etat: string; texte: string }

const RIVIERE = { monte: 'monte', baisse: 'baisse', stable: 'stable' } as const;

/** Des mots, pas des chiffres : un degré ou un millimètre de plus n'est pas une nouvelle. */
export function photographier(rando: Pick<Randonnee, 'meteo' | 'rivieres'>, etapes: Etape[], avis: Avis[], jour: string, le = Date.now()): Photographie {
  const sujets: Photographie['sujets'] = {};
  for (const e of etapes) {
    if (!e.prevision || e.date < jour) continue;
    const j = e.prevision.jour;
    const risques = aSurveiller(j);
    // Le signe en tête du temps change avec l'heure de lecture ; seuls les dangers et la pluie comptent.
    const pluie = (j.pluie ?? 0) >= 2 ? decrireTemps(j.code) : 'pas de pluie notable';
    sujets[`meteo-${e.date}`] = { nom: `Météo du ${formaterJour(e.date)}`, texte: risques.length ? risques.join(', ') : pluie };
  }
  for (const a of avis) sujets[`avis-${a.id}`] = { nom: a.titre, texte: a.etat === 'bon' ? 'aucune alerte' : a.texte };
  for (const r of rando.rivieres?.stations ?? []) {
    const t = tendance(r);
    sujets[`riviere-${r.id}`] = { nom: r.nom, texte: `${t ? RIVIERE[t] : 'tendance inconnue'}${aCraindre(r) ? ', à craindre pour les gués' : ''}` };
  }
  return { le, sujets };
}

/** Un sujet apparu ou disparu ne compte pas : le jour a passé, ou un service n'a pas répondu. */
export const comparer = (avant: Photographie, apres: Photographie): Changement[] =>
  Object.entries(apres.sujets).flatMap(([cle, { nom, texte }]) => {
    const a = avant.sujets[cle];
    return a && a.texte !== texte ? [{ nom, avant: a.texte, apres: texte }] : [];
  });
