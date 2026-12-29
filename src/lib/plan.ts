// Changement de plan en route : on dort ailleurs que prévu ce soir, que devient la suite ?
import type { PoiSurTrace, Randonnee, Reglages } from '../types';
import { ajouterJours } from './dates';
import { candidats, estGarde, etapesDe, proposerNuits, type Etape } from './etapes';
import { longueur } from './geo';
import { tempsRestant } from './temps';

export const ARRIVEE = 'arrivee';
/** On peut s'arrêter à un refuge que l'on vient à peine de dépasser. */
const DERRIERE_M = 500;
/** Au-delà, un refuge n'est pas une nuit possible pour ce soir. */
const HEURES_MAX = 14;

export interface Choix {
  id: string;
  nom: string;
  heures: number;
}

/** Où dormir ce soir : refuges atteignables depuis `d`, puis l'arrivée. */
export function nuitsPossibles(rando: Randonnee, reglages: Reglages, d: number): Choix[] {
  const total = longueur(rando.ligne);
  return [...candidats(rando.pois, total).filter((p) => p.d > d - DERRIERE_M), { id: ARRIVEE, nom: 'Arrivée : finir aujourd’hui', d: total }]
    .map((p) => ({ id: p.id, nom: p.nom, heures: tempsRestant(rando.profil, Math.min(d, p.d), p.d, reglages).heures }))
    .filter((c) => c.heures <= HEURES_MAX);
}

export interface Reservation {
  action: 'annuler' | 'deplacer' | 'reserver';
  refuge: PoiSurTrace;
  /** Date prévue jusqu'ici, et nouvelle date. */
  avant?: string;
  apres?: string;
}

export interface Plan {
  titre: string;
  nuits: string[];
  depart: string;
  /** À partir d'aujourd'hui ; la première part de la position actuelle. */
  etapes: Etape[];
  /** Heures de marche au-delà de la durée voulue par jour, toutes étapes réunies. */
  enTrop: number;
  reservations: Reservation[];
}

export function changerPlan(rando: Randonnee, reglages: Reglages, d: number, soir: string, jour: string): Plan[] {
  const total = longueur(rando.ligne);
  const refuges = candidats(rando.pois, total);
  const ce = refuges.find((p) => p.id === soir);
  if (!ce && soir !== ARRIVEE) return [];
  const ici = ce?.d ?? total;
  const prevues = refuges.filter((p) => rando.nuits.includes(p.id));

  // Nuits déjà passées : une par jour écoulé. Un refuge prévu mais dépassé aujourd'hui n'en est pas une.
  const derriere = prevues.filter((p) => p.d < ici && p.d <= d + 100);
  const ecoules = rando.depart ? Math.max(0, Math.round((Date.parse(jour) - Date.parse(rando.depart)) / 86_400_000)) : derriere.length;
  const passees = derriere.slice(0, ecoules);
  // Les étapes sont datées une par nuit : le départ est recalé pour que celle du jour tombe aujourd'hui.
  const depart = ajouterJours(jour, -passees.length);

  const avant = etapesDe({ ...rando, depart: rando.depart ?? depart }, reglages).filter((e) => e.id !== ARRIVEE && !passees.some((p) => p.id === e.id));
  const suite = prevues.filter((p) => p.d > ici + 100);
  const ceSoirPrevu = prevues.find((p) => !passees.includes(p));

  const construire = (titre: string, apres: string[]): Plan => {
    const nuits = [...passees.map((p) => p.id), ...(ce ? [ce.id, ...apres] : [])];
    const etapes = etapesDe({ ...rando, nuits, depart }, reglages).slice(passees.length);
    const premiere = etapes[0]!;
    etapes[0] = { ...premiere, de: Math.min(d, premiere.a), temps: tempsRestant(rando.profil, Math.min(d, premiere.a), premiere.a, reglages) };
    const reservations: Reservation[] = [];
    // Seuls les refuges gardés et les gîtes se réservent.
    for (const refuge of refuges.filter(estGarde)) {
      const a = avant.find((e) => e.id === refuge.id)?.date;
      const b = etapes.find((e) => e.id === refuge.id)?.date;
      // Nuit manquée un jour précédent : il est trop tard pour l'annuler.
      if (a === b || (!b && a! < jour)) continue;
      reservations.push({ action: !a ? 'reserver' : !b ? 'annuler' : 'deplacer', refuge, ...(a ? { avant: a } : {}), ...(b ? { apres: b } : {}) });
    }
    return { titre, nuits, depart, etapes, reservations, enTrop: etapes.reduce((s, e) => s + Math.max(0, e.temps.heures - reglages.heuresParJour), 0) };
  };
  if (!ce) return [construire('Finir aujourd’hui', [])];

  const reste = proposerNuits(
    rando.profil.filter((p) => p.d >= ici).map((p) => ({ ...p, d: p.d - ici })),
    refuges.filter((p) => p.d > ici).map((p) => ({ ...p, d: p.d - ici })),
    total - ici, reglages,
  ).nuits;
  const plans = [
    construire('Reprendre le plan prévu', suite.filter((p) => p !== ceSoirPrevu).map((p) => p.id)),
    construire('Décaler la suite', suite.map((p) => p.id)),
    construire('Recalculer la suite', reste),
  ];
  // Le conseillé d'abord : journées tenables, puis le moins de refuges à rappeler, puis le moins de jours.
  const uniques = plans.filter((p, i) => plans.findIndex((q) => q.nuits.join() === p.nuits.join()) === i);
  const quart = (h: number) => Math.round(h * 4);
  return uniques.sort((a, b) => quart(a.enTrop) - quart(b.enTrop) || a.reservations.length - b.reservations.length || a.etapes.length - b.etapes.length);
}
