// Nourriture à porter : combien de repas acheter à chaque épicerie du parcours, et ce que pèse le sac chaque matin.
import type { Commerce, Parties, Reglages } from '../types';
import { etapesDe } from './etapes';
import { haltes } from './ravitaillement';
import { encoreLa } from './signalements';

/** De quoi faire tous ses repas ; une fromagerie ou une boulangerie ne suffit pas. */
export const COMPLETS = ['épicerie', 'supermarché', 'magasin général'];
/** Une épicerie si près de l'endroit où l'on dort sert pour le repas du soir. */
const PRES_M = 1500;
/** Part de la journée : petit-déjeuner, midi et encas, soir. */
const PARTS = { matin: 0.2, midi: 0.45, soir: 0.35 };
type Repas = keyof typeof PARTS;

export interface Achat {
  /** Absent : ce que l'on emporte dès le départ. */
  commerce?: Commerce;
  jour: number;
  repas: Record<Repas, number>;
  kg: number;
}
export interface Vivres {
  achats: Achat[];
  /** Par journée : poids porté en partant le matin, petit-déjeuner mangé. */
  jours: { date: string; de: number; a: number; kg: number }[];
  /** Nuits où le soir et le matin sont pris au refuge. */
  auRefuge: string[];
  /** Épicerie à deux pas du départ. */
  surPlace?: Commerce;
}

/** Null tant que les commerces ne sont pas lus : ne pas annoncer « rien à acheter » à tort. */
export function prevoirVivres(rando: Parties<'commerces' | 'signalements' | 'pois' | 'nuits' | 'ligne' | 'profil' | 'depart'>, reglages: Reglages): Vivres | null {
  if (!rando.commerces) return null;
  const etapes = etapesDe(rando, reglages);
  const total = etapes.at(-1)!.a;
  const parJour = reglages.nourritureG / 1000;
  const magasins = haltes(encoreLa(rando.commerces, rando.signalements).filter((c) => COMPLETS.includes(c.nature))).map((h) => h.commerces[0]!);
  const surPlace = magasins.find((c) => c.d <= PRES_M);
  const nourri = etapes.map((e) => reglages.repasRefuge && /^refuge gardé/i.test(rando.pois.find((p) => p.id === e.id)?.detail ?? ''));

  // Tout ce qui arrive, dans l'ordre : au même endroit, l'achat passe avant le repas.
  type Fait = { jour: number; d: number; commerce?: Commerce; repas?: Repas; depart?: true };
  const faits: Fait[] = etapes.flatMap((e, jour): Fait[] => {
    const dernier = jour === etapes.length - 1;
    const achats = magasins.filter((c) => c.d > PRES_M && c.d < total - PRES_M).flatMap((c): Fait[] => {
      const nuit = etapes.slice(0, -1).find((n) => Math.abs(n.a - c.d) <= PRES_M);
      const d = nuit ? nuit.a : c.d;
      return d > e.de && d <= e.a ? [{ jour, d, commerce: c }] : [];
    });
    const midi: Fait = { jour, d: (e.de + e.a) / 2, repas: 'midi' };
    return [
      ...(jour > 0 && !nourri[jour - 1] ? [{ jour, d: e.de, repas: 'matin' as const }] : []),
      { jour, d: e.de, depart: true },
      ...[...achats, midi].sort((a, b) => a.d - b.d),
      ...(!dernier && !nourri[jour] ? [{ jour, d: e.a, repas: 'soir' as const }] : []),
    ];
  });

  const tous: Achat[] = [{ jour: 0, repas: { matin: 0, midi: 0, soir: 0 }, kg: 0 }];
  for (const f of faits) {
    if (f.commerce) tous.push({ commerce: f.commerce, jour: f.jour, repas: { matin: 0, midi: 0, soir: 0 }, kg: 0 });
    else if (f.repas) {
      tous.at(-1)!.repas[f.repas]++;
      tous.at(-1)!.kg += PARTS[f.repas] * parJour;
    }
  }
  // On n'achète que jusqu'à l'épicerie suivante : en y arrivant, le sac est vide.
  let n = 0;
  const jours: Vivres['jours'] = [];
  let reste = tous[0]!.kg;
  for (const f of faits) {
    if (f.commerce) reste = tous[++n]!.kg;
    else if (f.repas) reste -= PARTS[f.repas] * parJour;
    else jours.push({ date: etapes[f.jour]!.date, de: etapes[f.jour]!.de, a: etapes[f.jour]!.a, kg: Math.max(0, reste) });
  }
  return {
    achats: tous.filter((a) => a.kg > 0), jours,
    auRefuge: etapes.flatMap((e, i) => (nourri[i] ? [e.nom] : [])),
    ...(surPlace ? { surPlace } : {}),
  };
}

export const direRepas = ({ matin, midi, soir }: Achat['repas']): string =>
  [
    matin && `${matin} petit${matin > 1 ? 's' : ''}-déjeuner${matin > 1 ? 's' : ''}`,
    midi && `${midi} repas de midi`,
    soir && `${soir} repas du soir`,
  ].filter(Boolean).join(', ');
