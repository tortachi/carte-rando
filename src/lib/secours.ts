// En cas de pépin, sans réseau de données : où se replier et quoi transmettre aux secours.
import { estCamping } from './etapes';
import type { PointProfil, PoiSurTrace, Position, Reglages } from '../types';
import { formaterInstant } from './dates';
import { tempsRestant, type Restant } from './temps';

type Allure = Pick<Reglages, 'vitesseKmh' | 'monteeMh'>;

/** Temps pour revenir sur ses pas de `de` à `a` : ce qu'on avait descendu se remonte. */
export function tempsRetour(profil: PointProfil[], de: number, a: number, allure: Allure): Restant {
  const t = tempsRestant(profil, a, de, allure);
  return { ...t, plus: t.moins, moins: t.plus, heures: t.metres / 1000 / allure.vitesseKmh + t.moins / allure.monteeMh };
}

export interface Repli extends Restant {
  nom: string;
  sens: 'avant' | 'arriere';
  poi?: PoiSurTrace;
}

/** L'abri le plus proche devant et derrière (à défaut l'arrivée et le départ), le plus rapide d'abord. */
export function replis(pois: PoiSurTrace[], profil: PointProfil[], d: number, total: number, allure: Allure): Repli[] {
  const abris = pois.filter((p) => p.type === 'refuge' && !estCamping(p));
  const devant = abris.find((p) => p.d >= d);
  const derriere = abris.findLast((p) => p.d < d);
  const choix: Repli[] = [
    { nom: devant?.nom ?? 'Arrivée', sens: 'avant', ...(devant ? { poi: devant } : {}), ...tempsRestant(profil, d, devant?.d ?? total, allure) },
    { nom: derriere?.nom ?? 'Départ', sens: 'arriere', ...(derriere ? { poi: derriere } : {}), ...tempsRetour(profil, d, derriere?.d ?? 0, allure) },
  ];
  return choix.sort((a, b) => a.heures - b.heures);
}

/** Degrés décimaux : le format le plus simple à dicter et à coller dans une carte. */
export const coordonnees = ([lon, lat]: Position): string => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

export interface Localisation {
  position: Position;
  /** Rayon d'incertitude ; absent si la position est déduite de l'avancement et non du GPS. */
  precision?: number;
  date?: number;
  altitude: number | null;
}

export function messageSecours(l: Localisation, rando: string): string {
  const gps = l.precision !== undefined && l.date !== undefined;
  return [
    `Je suis en randonnée (${rando}).`,
    `Position ${gps ? `GPS à ${Math.round(l.precision!)} m près, le ${formaterInstant(l.date!)}` : 'approximative, sans GPS'} : ${coordonnees(l.position)}`,
    l.altitude === null ? '' : `Altitude : environ ${Math.round(l.altitude)} m.`,
  ].filter(Boolean).join('\n');
}

/** « ?& » : la forme comprise à la fois par Android et par l'iPhone. */
export const lienSms = (numero: string, message: string): string => `sms:${numero}?&body=${encodeURIComponent(message)}`;
