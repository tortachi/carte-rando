// Névés probables au printemps et au début de l'été : pentes raides, tournées au nord et hautes. Une règle générale, pas une mesure.
import type { Parties, Pente } from '../types';
import { altitudeA } from './temps';

/** Altitude à partir de laquelle un versant nord raide garde souvent de la neige, par quinzaine ; ordre de grandeur pour les Alpes et les Pyrénées. */
const SEUILS: Record<string, number> = { '04-1': 1500, '04-2': 1600, '05-1': 1800, '05-2': 2000, '06-1': 2200, '06-2': 2300, '07-1': 2500, '07-2': 2700 };

/** Versants nord-ouest à nord-est. */
const auNord = (versant: number): boolean => versant >= 292.5 || versant <= 67.5;

export function nevesProbables({ pentes, profil, ligne }: Parties<'pentes' | 'profil' | 'ligne'>, date: string): (Pente & { alt: number })[] {
  const seuil = SEUILS[`${date.slice(5, 7)}-${Number(date.slice(8, 10)) <= 15 ? 1 : 2}`];
  // La Réunion ou les Antilles n'ont pas de névés.
  if (seuil === undefined || !pentes || ligne[0]![1] < 35) return [];
  return pentes.passages.flatMap((p) => {
    const alt = altitudeA(profil, (p.de + p.a) / 2);
    return p.type === 'sur' && auNord(p.versant) && alt !== null && alt >= seuil ? [{ ...p, alt }] : [];
  });
}
