// Changement de plan en route : on dort ailleurs que prévu ce soir, que devient la suite ?
import type { PoiSurTrace, Randonnee, Reglages } from '../types';
import { ajouterJours } from './dates';
import { preferenceTente } from './bivouac';
import { candidats, estBivouac, estGarde, etapesDe, nuitsPrevues, proposerNuits, type Etape } from './etapes';
import { longueur } from './geo';
import { avecDetour, tempsRestant } from './temps';

export const ARRIVEE = 'arrivee';
/** On peut s'arrêter à un refuge que l'on vient à peine de dépasser. */
const DERRIERE_M = 500;
/** Préfixe du choix « rester une nuit de plus ». */
const REPOS = 'repos:';
/** Au-delà, un refuge n'est pas une nuit possible pour ce soir. */
const HEURES_MAX = 14;

export interface Choix {
  id: string;
  nom: string;
  heures: number;
}

/** Refuge où l'on se trouve, à peu de chose près. */
export const refugeIci = (rando: Randonnee, d: number): PoiSurTrace | undefined =>
  candidats(rando.pois, longueur(rando.ligne)).filter((p) => Math.abs(p.d - d) <= DERRIERE_M).sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d))[0];

/** Où dormir ce soir : refuges atteignables depuis `d`, puis l'arrivée. */
export function nuitsPossibles(rando: Randonnee, reglages: Reglages, d: number): Choix[] {
  const total = longueur(rando.ligne);
  const ici = refugeIci(rando, d);
  const marche = [...candidats(rando.pois, total).filter((p) => p.d > d - DERRIERE_M), { id: ARRIVEE, nom: 'Arrivée : finir aujourd’hui', d: total, ecart: 0 }]
    .map((p) => ({ id: p.id, nom: p.nom, heures: avecDetour(tempsRestant(rando.profil, Math.min(d, p.d), p.d, reglages), p.ecart, reglages).heures }))
    // Un bivouac tous les kilomètres : ceux d'une journée normale suffisent.
    .filter((c) => c.heures <= (estBivouac(c) ? reglages.heuresParJour + 2 : HEURES_MAX));
  return ici && !estBivouac(ici) ? [...marche, { id: REPOS + ici.id, nom: `Jour de repos à ${ici.nom}`, heures: 0 }] : marche;
}

export interface Reservation {
  action: 'annuler' | 'deplacer' | 'reserver';
  refuge: PoiSurTrace;
  /** Dates prévues jusqu'ici à changer, et nouvelles dates. */
  avant: string[];
  apres: string[];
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
  const repos = soir.startsWith(REPOS);
  const cible = repos ? soir.slice(REPOS.length) : soir;
  const ce = refuges.find((p) => p.id === cible);
  if (!ce && cible !== ARRIVEE) return [];
  const ici = ce?.d ?? total;
  const prevues = nuitsPrevues(rando, total);

  // Nuits déjà passées : une par jour écoulé. Un refuge prévu mais dépassé aujourd'hui n'en est pas une.
  const derriere = prevues.filter((p) => p.d <= d + 100 && (p.d < ici || (repos && p === ce)));
  const ecoules = rando.depart ? Math.max(0, Math.round((Date.parse(jour) - Date.parse(rando.depart)) / 86_400_000)) : derriere.length;
  const consommees = Math.min(ecoules, derriere.length);
  const passees = derriere.slice(0, consommees);
  // Repos dans un refuge imprévu : la nuit écoulée que le plan n'explique pas a été passée ici.
  if (repos && !passees.includes(ce!) && (!rando.depart || consommees < ecoules)) passees.push(ce!);
  // Le soir de l'arrivée, un jour de repos veut dire cette nuit et la suivante.
  const surPlace = repos && !passees.includes(ce!) ? 2 : 1;
  // Les étapes sont datées une par nuit : le départ est recalé pour que celle du jour tombe aujourd'hui.
  const depart = ajouterJours(jour, -passees.length);

  // Nuits prévues qui restent, avec leur date d'avant ; la première est celle de ce soir dans l'ancien plan.
  const restantes = etapesDe({ ...rando, depart: rando.depart ?? depart }, reglages).slice(consommees).filter((e) => e.id !== ARRIVEE);
  const aVenir = prevues.slice(consommees);
  // La suite garde ce qui est plus loin, et les nuits de repos déjà prévues au refuge de ce soir.
  const deCeSoir = aVenir.flatMap((p, i) => (p === ce ? [i] : [])).slice(0, surPlace);
  const suite = aVenir.map((p, i) => ({ p, i })).filter(({ p, i }) => p.d > ici + 100 || (p === ce && !deCeSoir.includes(i)));

  const construire = (titre: string, apres: string[]): Plan => {
    const nuits = [...passees.map((p) => p.id), ...(ce ? [...Array<string>(surPlace).fill(ce.id), ...apres] : [])];
    const etapes = etapesDe({ ...rando, nuits, depart }, reglages).slice(passees.length);
    const premiere = etapes[0]!;
    if (!premiere.repos) etapes[0] = { ...premiere, de: Math.min(d, premiere.a), detour: ce?.ecart ?? 0, temps: avecDetour(tempsRestant(rando.profil, Math.min(d, premiere.a), premiere.a, reglages), ce?.ecart, reglages) };
    const reservations: Reservation[] = [];
    // Seuls les refuges gardés et les gîtes se réservent.
    for (const refuge of refuges.filter(estGarde)) {
      const dates = (liste: Etape[]) => liste.filter((e) => e.id === refuge.id).map((e) => e.date);
      const [a, b] = [dates(restantes), dates(etapes)];
      const avant = a.filter((x) => !b.includes(x));
      const nouvelles = b.filter((x) => !a.includes(x));
      // Nuit manquée un jour précédent : il est trop tard pour l'annuler.
      const annulables = avant.filter((x) => x >= jour);
      if (nouvelles.length) reservations.push({ action: avant.length ? 'deplacer' : 'reserver', refuge, avant, apres: nouvelles });
      else if (annulables.length) reservations.push({ action: 'annuler', refuge, avant: annulables, apres: [] });
    }
    return { titre, nuits, depart, etapes, reservations, enTrop: etapes.reduce((s, e) => s + Math.max(0, e.temps.heures - reglages.heuresParJour), 0) };
  };
  if (!ce) return [construire('Finir aujourd’hui', [])];

  const reste = proposerNuits(
    rando.profil.filter((p) => p.d >= ici).map((p) => ({ ...p, d: p.d - ici })),
    refuges.filter((p) => p.d > ici).map((p) => ({ ...p, d: p.d - ici })),
    total - ici, reglages, reglages.tente ? preferenceTente(rando, reglages) : undefined, ce.ecart,
  ).nuits;
  const plans = [
    construire('Reprendre le plan prévu', suite.filter(({ i }) => i >= surPlace).map(({ p }) => p.id)),
    construire('Décaler la suite', suite.map(({ p }) => p.id)),
    construire('Recalculer la suite', reste),
  ];
  // Le conseillé d'abord : journées tenables, puis le moins de refuges à rappeler, puis le moins de jours.
  const uniques = plans.filter((p, i) => plans.findIndex((q) => q.nuits.join() === p.nuits.join()) === i);
  const quart = (h: number) => Math.round(h * 4);
  return uniques.sort((a, b) => quart(a.enTrop) - quart(b.enTrop) || a.reservations.length - b.reservations.length || a.etapes.length - b.etapes.length);
}
