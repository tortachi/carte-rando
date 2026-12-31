// La météo heure par heure, là où l'on sera à cette heure-là.
import type { Position, Randonnee, Reglages } from '../types';
import { projeter } from './geo';
import { GRADIENT } from './meteo';
import { altitudeA, PART_PAUSES, tempsRestant } from './temps';

export interface HeureDeMarche {
  /** De `h` heures à `h + 1`, à l'heure du lieu. */
  h: number;
  /** Où l'on sera, en mètres depuis le départ. */
  de: number;
  a: number;
  alt: number | null;
  code: number | null;
  t: number | null;
  ressenti: number | null;
  pluie: number | null;
  neige: number | null;
  proba: number | null;
  rafales: number | null;
  uv: number | null;
}

type Source = Pick<Randonnee, 'profil' | 'meteo'>;

/** De `depart` (en heures, 8,5 pour 8 h 30) à l'arrivée ou à minuit, pauses comprises ; vide si la prévision n'a pas les heures de ce jour. */
export function heuresDeMarche({ profil, meteo }: Source, reglages: Reglages, date: string, de: number, a: number, depart: number): HeureDeMarche[] {
  if (!meteo?.points.some((p) => p.jours.some((j) => j.date === date && j.heures)) || a <= de) return [];
  // Le temps jusqu'à quarante endroits de l'étape ; entre deux, on compte une allure égale.
  const reperes = Array.from({ length: 41 }, (_, i) => {
    const d = de + ((a - de) * i) / 40;
    return { d, h: depart + tempsRestant(profil, de, d, reglages).heures * (1 + PART_PAUSES) };
  });
  const ou = (h: number): number => {
    const i = reperes.findIndex((r) => r.h >= h);
    if (i < 0) return a;
    if (i === 0) return de;
    const [x, y] = [reperes[i - 1]!, reperes[i]!];
    return y.h === x.h ? y.d : x.d + ((y.d - x.d) * (h - x.h)) / (y.h - x.h);
  };
  const fin = Math.min(24, reperes.at(-1)!.h);
  const heures: HeureDeMarche[] = [];
  for (let h = Math.floor(depart); h < fin; h++) {
    const [debut, bout] = [ou(Math.max(h, depart)), ou(Math.min(h + 1, fin))];
    const milieu = (debut + bout) / 2;
    const alt = altitudeA(profil, milieu);
    const point = meteo.points.reduce((m, p) => (Math.abs(p.d - milieu) < Math.abs(m.d - milieu) ? p : m));
    const v = point.jours.find((j) => j.date === date)?.heures;
    if (!v) continue;
    const ici = (x: number | null | undefined) => (x == null ? null : x + (alt === null ? 0 : (point.alt - alt) * GRADIENT));
    heures.push({
      h, de: debut, a: bout, alt, code: v.code[h] ?? null, t: ici(v.t[h]), ressenti: ici(v.ressenti[h]),
      pluie: v.pluie[h] ?? null, neige: v.neige[h] ?? null, proba: v.proba[h] ?? null, rafales: v.rafales[h] ?? null, uv: v.uv[h] ?? null,
    });
  }
  return heures;
}

export interface Endroit { nom: string; position: Position; d: number }

const RISQUES: [nom: string, signe: string, (h: HeureDeMarche) => boolean][] = [
  ['Orage', '⛈️', (h) => (h.code ?? 0) >= 95],
  ['Neige', '🌨️', (h) => (h.neige ?? 0) >= 0.3],
  ['Pluie', '🌧️', (h) => (h.pluie ?? 0) >= 0.3 && (h.neige ?? 0) < 0.3 && (h.code ?? 0) < 95],
  ['Vent fort', '💨', (h) => (h.rafales ?? 0) >= 60],
];
/** Un col ou un refuge à cette distance du milieu dit mieux où l'on sera qu'un kilomètre. */
const PRES_M = 700;

/** « Pluie de 14 h à 16 h : vous serez vers le col de la Vanoise, à 2 517 m. » Une phrase par risque, à sa première heure. */
export function direRisques(heures: HeureDeMarche[], endroits: Pick<Endroit, 'nom' | 'd'>[]): string[] {
  return RISQUES.flatMap(([nom, signe, vrai]) => {
    const i = heures.findIndex(vrai);
    if (i < 0) return [];
    let j = i;
    while (heures[j + 1] && vrai(heures[j + 1]!)) j++;
    const [un, dernier] = [heures[i]!, heures[j]!];
    const milieu = (un.de + dernier.a) / 2;
    const lieu = endroits.filter((e) => Math.abs(e.d - milieu) <= PRES_M).sort((a, b) => Math.abs(a.d - milieu) - Math.abs(b.d - milieu))[0];
    const alts = heures.slice(i, j + 1).flatMap((h) => (h.alt === null ? [] : [h.alt]));
    const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');
    const haut = alts.length ? `, vers ${(Math.round(Math.max(...alts) / 50) * 50).toLocaleString('fr-FR')} m` : '';
    const suite = heures.slice(j + 1).some(vrai) ? ' Puis à nouveau plus tard.' : '';
    return [`${signe} ${nom} de ${un.h} h à ${dernier.h + 1} h : vous serez ${lieu ? `près de « ${lieu.nom} »` : `du km ${km(un.de)} au km ${km(dernier.a)}`}${haut}.${suite}`];
  });
}

/** Cols, sommets et refuges du parcours, pour nommer un endroit. */
export const endroitsDe = ({ lieux, pois, ligne }: Pick<Randonnee, 'lieux' | 'pois' | 'ligne'>): Pick<Endroit, 'nom' | 'd'>[] => [
  ...(lieux ?? []).filter((l) => l.categorie === 'passage' && l.ecart < 300),
  ...pois.filter((p) => p.type === 'refuge' && p.ecart < 300),
].map(({ nom, position, d }) => ({ nom, d: d ?? projeter(ligne, position).d }));
