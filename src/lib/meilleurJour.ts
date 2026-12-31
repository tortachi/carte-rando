// Quel jour partir : chaque départ possible dans la prévision, du plus beau au moins beau.
import type { Meteo, MeteoJour, Randonnee, Reglages } from '../types';
import { ajouterJours, aujourdHui } from './dates';
import { etapesDe } from './etapes';
import { aSurveiller } from './meteo';

/** De 0 (parfait) à beaucoup : ce qui gâche ou met en danger une journée de marche. */
export function peine(j: MeteoJour): number {
  const orage = j.code !== null && j.code >= 95 ? 40 : 0;
  const pluie = Math.min(30, (j.pluie ?? 0) * 2) * ((j.proba ?? 50) / 100);
  const vent = Math.max(0, (j.rafales ?? 0) - 40) * 0.6;
  const froid = Math.max(0, -5 - (j.tmin ?? 0));
  const chaud = Math.max(0, (j.tmax ?? 0) - 27) * 2;
  const ciel = j.code === null ? 5 : j.code <= 1 ? 0 : j.code === 2 ? 2 : 5;
  return orage + pluie + vent + froid + chaud + ciel;
}

export interface Depart {
  date: string;
  /** La pire journée compte double : un seul orage suffit à gâcher une rando. */
  peine: number;
  risques: string[];
}
export function meilleursDeparts(rando: Pick<Randonnee, 'ligne' | 'profil' | 'pois' | 'nuits'> & { meteo?: Meteo | undefined }, reglages: Reglages, depuis = aujourdHui()): Depart[] {
  if (!rando.meteo) return [];
  const out: Depart[] = [];
  for (let i = 0; i < 16; i++) {
    const depart = ajouterJours(depuis, i);
    const jours = etapesDe({ ...rando, meteo: rando.meteo, depart }, reglages).map((e) => e.prevision?.jour);
    if (jours.some((j) => !j)) continue; // la prévision ne couvre pas toute la rando
    const notes = jours.map((j) => peine(j!));
    out.push({ date: depart, peine: Math.max(...notes) + notes.reduce((a, b) => a + b, 0) / notes.length, risques: [...new Set(jours.flatMap((j) => aSurveiller(j!)))] });
  }
  return out.sort((a, b) => a.peine - b.peine || a.date.localeCompare(b.date));
}
