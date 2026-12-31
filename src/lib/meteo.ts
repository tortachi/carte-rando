// Météo Open-Meteo (CC BY 4.0, usage non commercial), relevée avant le départ et lue sans réseau.
import type { Meteo, MeteoHeures, MeteoJour, MeteoNuit, PointMeteo, PointProfil, Position } from '../types';
import { aujourdHui } from './dates';
import { positionA } from './geo';
import { lireJson } from './http';
import { meteo as validerMeteo } from './partage';

const API = 'https://api.open-meteo.com/v1/forecast';
const CHAMPS = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max,snowfall_sum,apparent_temperature_min,uv_index_max';

const PAR_HEURE = 'weather_code,temperature_2m,precipitation,wind_gusts_10m,apparent_temperature,snowfall,precipitation_probability,uv_index,freezing_level_height';
/** Refroidissement moyen de l'air avec l'altitude, en °C par mètre. */
export const GRADIENT = 0.0065;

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
  } & Partial<Record<'snowfall_sum' | 'apparent_temperature_min' | 'uv_index_max', (number | null)[]>>;
  hourly?: {
    time: string[];
    weather_code: (number | null)[];
    temperature_2m: (number | null)[];
    precipitation: (number | null)[];
    wind_gusts_10m: (number | null)[];
  } & Partial<Record<'apparent_temperature' | 'snowfall' | 'precipitation_probability' | 'uv_index' | 'freezing_level_height', (number | null)[]>>;
}

const estOrage = (code: number | null | undefined): boolean => (code ?? 0) >= 95;

/** Pluie, rafales et temps d'une heure décrivent les soixante minutes qui la précèdent. */
function heuresDuJour(h: NonNullable<Reponse['hourly']>, date: string): Pick<MeteoJour, 'orage' | 'nuit'> {
  const debut = h.time.indexOf(`${date}T00:00`);
  if (debut < 0) return {};
  const orages = Array.from({ length: 24 }, (_, i) => i + 1).filter((i) => estOrage(h.weather_code[debut + i]));
  const nuit = Array.from({ length: 12 }, (_, i) => debut + 21 + i);
  // Une heure sans mesure pourrait cacher un orage : la nuit entière est alors dite inconnue.
  const complete = nuit.every((i) => [h.temperature_2m, h.precipitation, h.wind_gusts_10m, h.weather_code].every((v) => v[i] != null));
  return {
    ...(orages.length ? { orage: { de: orages[0]! - 1, a: orages.at(-1)! } } : {}),
    ...(complete ? {
      nuit: {
        tmin: Math.min(...nuit.map((i) => h.temperature_2m[i]!)),
        pluie: nuit.reduce((s, i) => s + (h.precipitation[i] ?? 0), 0),
        rafales: Math.max(...nuit.map((i) => h.wind_gusts_10m[i] ?? 0)),
        orage: nuit.some((i) => estOrage(h.weather_code[i])),
      },
    } : {}),
  };
}

/** Au-delà, l'heure annoncée ne vaut plus rien, et tout garder pèserait lourd. */
const JOURS_HEURES = 5;

function parHeure(h: NonNullable<Reponse['hourly']>, date: string, rang: number): Pick<MeteoJour, 'zero' | 'heures'> {
  const debut = h.time.indexOf(`${date}T00:00`);
  if (debut < 0) return {};
  /** Une valeur instantanée se lit au début de l'heure ; un cumul est écrit à sa fin. */
  const ligne = (v: (number | null)[] | undefined, decale: 0 | 1) => Array.from({ length: 24 }, (_, i) => v?.[debut + i + decale] ?? null);
  const gel = ligne(h.freezing_level_height, 0).slice(8, 19).filter((x) => x !== null);
  const heures: MeteoHeures = {
    code: ligne(h.weather_code, 1), t: ligne(h.temperature_2m, 0), ressenti: ligne(h.apparent_temperature, 0), pluie: ligne(h.precipitation, 1),
    neige: ligne(h.snowfall, 1), proba: ligne(h.precipitation_probability, 1), rafales: ligne(h.wind_gusts_10m, 1), uv: ligne(h.uv_index, 0),
  };
  return { ...(gel.length ? { zero: Math.min(...gel) } : {}), ...(rang < JOURS_HEURES ? { heures } : {}) };
}

const versJours = ({ daily: j, hourly }: Reponse): MeteoJour[] =>
  j.time.map((date, i) => ({
    date,
    code: j.weather_code[i] ?? null,
    tmin: j.temperature_2m_min[i] ?? null,
    tmax: j.temperature_2m_max[i] ?? null,
    pluie: j.precipitation_sum[i] ?? null,
    proba: j.precipitation_probability_max[i] ?? null,
    rafales: j.wind_gusts_10m_max[i] ?? null,
    ...(j.snowfall_sum ? { neige: j.snowfall_sum[i] ?? null } : {}),
    ...(j.apparent_temperature_min ? { ressenti: j.apparent_temperature_min[i] ?? null } : {}),
    ...(j.uv_index_max ? { uv: j.uv_index_max[i] ?? null } : {}),
    ...(hourly ? { ...heuresDuJour(hourly, date), ...parHeure(hourly, date, i) } : {}),
  }));

export async function releverMeteo(points: PointHaut[]): Promise<Meteo> {
  if (!points.length) throw new Error('Relief manquant.');
  const q = new URLSearchParams({
    latitude: points.map((p) => p.position[1].toFixed(4)).join(','),
    longitude: points.map((p) => p.position[0].toFixed(4)).join(','),
    elevation: points.map((p) => p.alt).join(','),
    daily: CHAMPS,
    hourly: PAR_HEURE,
    timezone: 'auto',
    forecast_days: '16',
  });
  const corps = await lireJson<Reponse | Reponse[]>(`${API}?${q}`, 'Open-Meteo');
  const liste = Array.isArray(corps) ? corps : [corps];
  // Vérifiée ici : en marche, elle s'affiche avant d'être enregistrée.
  return validerMeteo({ releveLe: Date.now(), points: points.map((p, i) => ({ ...p, jours: versJours(liste[i]!) })) });
}

/** Le temps le plus gênant d'abord : les codes de l'OMM ne sont pas rangés par danger. */
const gravite = (code: number | null): number =>
  code === null ? -1 : estOrage(code) ? 400 : [56, 57, 66, 67].includes(code) ? 300 : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 200 + code : code;

const plusGrand = (v: (number | null)[]): number | null => v.reduce<number | null>((m, x) => (x !== null && (m === null || x > m) ? x : m), null);

export interface Prevision {
  alt: number;
  jour: MeteoJour;
  /** Il manque le temps, la pluie ou les rafales quelque part : ne pas en conclure qu'il fera beau. */
  incomplete?: true;
}

/**
 * Prévision du jour entre `de` et `a` : températures au point le plus haut (le plus proche si l'étape est courte),
 * et pour l'orage, le vent et la pluie, le pire de tous les points : un orage plus bas compte aussi.
 */
export function meteoEtape(meteo: Meteo | undefined, date: string, de: number, a: number): Prevision | null {
  if (!meteo?.points.length) return null;
  const dedans = meteo.points.filter((p) => p.d >= de && p.d <= a);
  const milieu = (de + a) / 2;
  const point = dedans.length
    ? dedans.reduce((m, p) => (p.alt > m.alt ? p : m))
    : meteo.points.reduce((m, p) => (Math.abs(p.d - milieu) < Math.abs(m.d - milieu) ? p : m));
  const jour = point.jours.find((j) => j.date === date);
  if (!jour || jour.tmin === null) return null;
  const tous = (dedans.length ? dedans : [point]).flatMap((p) => p.jours.find((j) => j.date === date) ?? []);
  const attendus = dedans.length || 1;
  const incomplete = tous.length < attendus || tous.some((j) => j.code === null || j.pluie === null || j.rafales === null);
  const [neige, froid, uv] = [plusGrand(tous.map((j) => j.neige ?? null)), plusGrand(tous.map((j) => (j.ressenti == null ? null : -j.ressenti))), plusGrand(tous.map((j) => j.uv ?? null))];
  const orages = tous.flatMap((j) => j.orage ?? []);
  return {
    alt: point.alt,
    ...(incomplete ? { incomplete } : {}),
    jour: {
      ...jour,
      code: tous.reduce((m, j) => (gravite(j.code) > gravite(m) ? j.code : m), jour.code),
      pluie: plusGrand(tous.map((j) => j.pluie)), proba: plusGrand(tous.map((j) => j.proba)), rafales: plusGrand(tous.map((j) => j.rafales)),
      ...(neige === null ? {} : { neige }), ...(froid === null ? {} : { ressenti: -froid }), ...(uv === null ? {} : { uv }),
      ...(orages.length ? { orage: { de: Math.min(...orages.map((o) => o.de)), a: Math.max(...orages.map((o) => o.a)) } } : {}),
    },
  };
}

/** Prévision de la nuit du `date` au lendemain, là où l'on dort ; la température est ramenée à cette altitude. */
export function meteoNuit(meteo: Meteo | undefined, date: string, d: number, alt: number | null): MeteoNuit | null {
  if (!meteo?.points.length) return null;
  const point = meteo.points.reduce((m, p) => (Math.abs(p.d - d) < Math.abs(m.d - d) ? p : m));
  const nuit = point.jours.find((j) => j.date === date)?.nuit;
  return nuit ? { ...nuit, tmin: nuit.tmin + (alt === null ? 0 : (point.alt - alt) * GRADIENT) } : null;
}

export const risquesNuit = (n: MeteoNuit): string[] =>
  [n.orage && 'orage', n.rafales >= 50 && 'vent fort pour une tente', n.tmin <= 0 && 'gel', n.pluie >= 10 && 'forte pluie'].filter((x): x is string => Boolean(x));

/** À partir de quatre jours, l'indice de confiance de Météo-France est rarement bon. */
const LOIN_JOURS = 4;
/** Vraie si le `date` était encore loin quand la prévision a été lue. */
export const peuSure = (meteo: Meteo, date: string): boolean =>
  (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${aujourdHui(new Date(meteo.releveLe))}T00:00:00Z`)) / 86_400_000 >= LOIN_JOURS;

/** « 30 heures », « 3 jours » quand la prévision a un jour ou plus ; null si elle est récente. */
export function vieille(meteo: Meteo, maintenant = Date.now()): string | null {
  const heures = (maintenant - meteo.releveLe) / 3_600_000;
  return heures < 24 ? null : heures < 48 ? `${Math.floor(heures)} heures` : `${Math.floor(heures / 24)} jours`;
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
    (estOrage(j.code) || j.orage) && (j.orage ? `orage entre ${j.orage.de} h et ${j.orage.a} h` : 'orage'),
    j.code !== null && [56, 57, 66, 67].includes(j.code) && 'verglas',
    (neige || (j.neige ?? 0) >= 1) && ((j.neige ?? 0) >= 1 ? `neige, ${Math.round(j.neige!)} cm` : 'neige'),
    (j.rafales ?? 0) >= 60 && 'vent fort',
    (j.tmin ?? 1) <= 0 && 'gel',
    (j.ressenti ?? 0) <= -10 && `froid ressenti jusqu’à −${Math.abs(Math.round(j.ressenti!))} °C`,
    (j.uv ?? 0) >= 8 && 'UV très forts',
    (j.pluie ?? 0) >= 10 && 'fortes précipitations',
  ].filter((x): x is string => Boolean(x));
}
