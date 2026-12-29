// Météo Open-Meteo (CC BY 4.0, usage non commercial), relevée avant le départ et lue sans réseau.
import type { Meteo, MeteoJour, PointMeteo, PointProfil, Position } from '../types';
import { positionA } from './geo';

const API = 'https://api.open-meteo.com/v1/forecast';
const CHAMPS = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max';

type PointHaut = Omit<PointMeteo, 'jours'>;

/**
 * Le point le plus haut de chaque tronçon d'environ 5 km (40 points au plus) : la météo
 * y est la plus dure, et toute étape peut être recomposée ensuite sans réseau.
 */
export function pointsHauts(ligne: Position[], profil: PointProfil[]): PointHaut[] {
  const total = profil.at(-1)?.d ?? 0;
  const pas = Math.max(5000, total / 40);
  const hauts = new Map<number, { d: number; alt: number }>();
  for (const { d, alt } of profil) {
    if (alt === null) continue;
    const bloc = Math.min(Math.floor(d / pas), Math.max(0, Math.ceil(total / pas) - 1));
    if (!hauts.has(bloc) || alt > hauts.get(bloc)!.alt) hauts.set(bloc, { d, alt });
  }
  return [...hauts.values()].map(({ d, alt }) => ({ d, alt: Math.round(alt), position: positionA(ligne, d) }));
}

interface Reponse {
  daily: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    precipitation_sum: (number | null)[];
    precipitation_probability_max: (number | null)[];
    wind_gusts_10m_max: (number | null)[];
  };
}

const versJours = ({ daily: j }: Reponse): MeteoJour[] =>
  j.time.map((date, i) => ({
    date,
    code: j.weather_code[i] ?? null,
    tmin: j.temperature_2m_min[i] ?? null,
    tmax: j.temperature_2m_max[i] ?? null,
    pluie: j.precipitation_sum[i] ?? null,
    proba: j.precipitation_probability_max[i] ?? null,
    rafales: j.wind_gusts_10m_max[i] ?? null,
  }));

export async function releverMeteo(points: PointHaut[]): Promise<Meteo> {
  if (!points.length) throw new Error('Relief manquant.');
  const q = new URLSearchParams({
    latitude: points.map((p) => p.position[1].toFixed(4)).join(','),
    longitude: points.map((p) => p.position[0].toFixed(4)).join(','),
    elevation: points.map((p) => p.alt).join(','),
    daily: CHAMPS,
    timezone: 'auto',
    forecast_days: '16',
  });
  const reponse = await fetch(`${API}?${q}`);
  if (!reponse.ok) throw new Error(`Open-Meteo : ${reponse.status}`);
  const corps = (await reponse.json()) as Reponse | Reponse[];
  const liste = Array.isArray(corps) ? corps : [corps];
  return { releveLe: Date.now(), points: points.map((p, i) => ({ ...p, jours: versJours(liste[i]!) })) };
}

/** Prévision du jour au point le plus haut entre `de` et `a` (le plus proche si l'étape est courte). */
export function meteoEtape(meteo: Meteo | undefined, date: string, de: number, a: number): { alt: number; jour: MeteoJour } | null {
  if (!meteo?.points.length) return null;
  const dedans = meteo.points.filter((p) => p.d >= de && p.d <= a);
  const milieu = (de + a) / 2;
  const point = dedans.length
    ? dedans.reduce((m, p) => (p.alt > m.alt ? p : m))
    : meteo.points.reduce((m, p) => (Math.abs(p.d - milieu) < Math.abs(m.d - milieu) ? p : m));
  const jour = point.jours.find((j) => j.date === date);
  return jour && jour.tmin !== null ? { alt: point.alt, jour } : null;
}

export function decrireTemps(code: number | null): string {
  if (code === null) return 'Temps inconnu';
  if (code === 0) return '☀️ Ciel clair';
  if (code <= 2) return '🌤️ Quelques nuages';
  if (code === 3) return '☁️ Couvert';
  if (code <= 48) return '🌫️ Brouillard';
  if (code === 56 || code === 57 || code === 66 || code === 67) return '🧊 Pluie verglaçante';
  if (code <= 55) return '🌦️ Bruine';
  if (code <= 65) return '🌧️ Pluie';
  if (code <= 77) return '🌨️ Neige';
  if (code <= 82) return '🌧️ Averses';
  if (code <= 86) return '🌨️ Averses de neige';
  return '⛈️ Orage';
}

/** Ce qui doit faire réfléchir avant de partir en montagne. */
export function aSurveiller(j: MeteoJour): string[] {
  const neige = j.code !== null && ((j.code >= 71 && j.code <= 77) || j.code === 85 || j.code === 86);
  return [
    j.code !== null && j.code >= 95 && 'orage',
    neige && 'neige',
    (j.rafales ?? 0) >= 60 && 'vent fort',
    (j.tmin ?? 1) <= 0 && 'gel',
    (j.pluie ?? 0) >= 10 && 'fortes précipitations',
  ].filter((x): x is string => Boolean(x));
}
