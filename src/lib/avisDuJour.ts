// Ce que « Prêt à partir ? » retient des alertes du jour. Sans carte valable, il le dit : ce n'est jamais « rien à signaler ».
import type { Randonnee } from '../types';
import { direAlertes, direRisque, fenetre, prefecturesFeux, risqueDuJour, saisonFeux, saisonNeige, tropTot, vigilanceEntre, vigilanceVieille, type Bulletins, type Territoires } from './bulletins';
import { aujourdHui, formaterInstant } from './dates';

export interface Connues { bulletins: Bulletins | null; territoires: Territoires | null }
interface Avis { id: string; titre: string; etat: 'manque' | 'attention' | 'bon'; texte: string }

export function avisAlertes(rando: Randonnee, dernier: string, { bulletins, territoires }: Connues, maintenant: number): Avis[] {
  const quand = fenetre(rando.depart, dernier, maintenant);
  if (!quand || !territoires) return [];
  const avis: Avis[] = [];
  const { departements, massifs } = territoires;
  const premier = aujourdHui(new Date(quand.de));
  if (!tropTot(quand.de, maintenant)) {
    if (departements.length) {
      const p = { id: 'vigilance', titre: 'Vigilance météo' };
      const vues = vigilanceEntre(bulletins, departements, quand.de, quand.a);
      const vieille = vigilanceVieille(bulletins, maintenant);
      if (!vues) avis.push({ ...p, etat: 'attention', texte: 'Pas de carte valable : ouvrez l’appli avec du réseau juste avant de partir.' });
      else if (vues.length) avis.push({ ...p, etat: vues.some((v) => v.alertes.some((a) => a.couleur >= 3)) ? 'manque' : 'attention', texte: `${vues.map(direAlertes).join('. ')}.` });
      else avis.push({ ...p, etat: vieille ? 'attention' : 'bon', texte: `Aucune alerte aujourd’hui et demain, d’après la carte du ${formaterInstant(bulletins!.vigilance!.emis)}${vieille ? ', déjà ancienne' : ''}.` });
    }
    if (massifs.length && saisonNeige(premier)) {
      const lus = massifs.map((m) => ({ m, r: risqueDuJour(bulletins, m.id, maintenant) }));
      const pire = Math.max(0, ...lus.map(({ r }) => r?.risque ?? 0));
      const sur = lus.every(({ r }) => r?.bulletin) && pire === 1;
      avis.push({ id: 'avalanche', titre: 'Risque d’avalanche', etat: pire >= 4 ? 'manque' : sur ? 'bon' : 'attention', texte: `${lus.map(({ m, r }) => `${m.nom} : ${r ? direRisque(r) : 'lisez le bulletin du jour'}`).join('. ')}.` });
    }
  }
  const feux = saisonFeux(premier) ? prefecturesFeux(departements) : [];
  if (feux.length) avis.push({ id: 'incendie', titre: 'Risque d’incendie', etat: 'attention', texte: `Massifs parfois fermés du jour au lendemain (${feux.map((f) => f.nom).join(', ')}) : regardez la carte de la préfecture la veille.` });
  return avis;
}

/** Risque de chaque massif, en saison, pour l'écrire à côté des pentes raides. */
export const direAvalanches = ({ bulletins, territoires }: Connues, maintenant: number): string[] =>
  saisonNeige(aujourdHui(new Date(maintenant))) ? (territoires?.massifs ?? []).flatMap((m) => {
    const r = risqueDuJour(bulletins, m.id, maintenant);
    return r ? [`${m.nom}, aujourd’hui : ${direRisque(r)}.`] : [];
  }) : [];
