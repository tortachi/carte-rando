// Débit ou hauteur des rivières près du parcours, mesurés en direct (Hub'Eau, Licence Ouverte).
import type { Position, Riviere, Rivieres } from '../../types';
import { noter } from '../erreurs';
import { lireJson } from '../http';
import { creerProche, emprises, parLots } from './bdtopo';

const API = 'https://hubeau.eaufrance.fr/api/v2/hydrometrie';
const PRES_M = 8000;
const MAX_STATIONS = 6;
/** Le service garde trente jours. */
const JOURS = 29;
const HEURE = 3_600_000;

interface Station { code_station: string; libelle_station: string; libelle_cours_eau: string | null; longitude_station: number; latitude_station: number }
export interface Mesure { date_obs: string; resultat_obs: number | null }

/** Dernière mesure, celle de la veille à la même heure, et le niveau médian du mois ; rien si la station se tait depuis un jour. */
export function resumerMesures(mesures: Mesure[], maintenant = Date.now()): Pick<Riviere, 'le' | 'valeur' | 'hier' | 'habituel'> | null {
  // Le service les donne dans le désordre.
  const lues = mesures.flatMap((m) => (typeof m.resultat_obs === 'number' ? [{ t: Date.parse(m.date_obs), v: m.resultat_obs }] : [])).sort((a, b) => a.t - b.t);
  const derniere = lues.at(-1);
  if (!derniere || maintenant - derniere.t > 24 * HEURE) return null;
  const veille = lues.reduce((m, x) => (Math.abs(derniere.t - x.t - 24 * HEURE) < Math.abs(derniere.t - m.t - 24 * HEURE) ? x : m));
  const ranges = lues.map((x) => x.v).sort((a, b) => a - b);
  return {
    le: derniere.t, valeur: derniere.v,
    hier: Math.abs(derniere.t - veille.t - 24 * HEURE) <= 3 * HEURE ? veille.v : null,
    // Quelques heures de mesures ne disent pas ce qui est habituel.
    habituel: lues.length >= 24 * 7 ? ranges[Math.floor(ranges.length / 2)]! : null,
  };
}

export async function rivieresLeLong(ligne: Position[]): Promise<Rivieres> {
  const proche = creerProche(ligne, PRES_M);
  const stations = new Map<string, Station & { d: number; ecart: number }>();
  const cadres = emprises(ligne, PRES_M, 40_000);
  for (const { data } of await parLots(cadres, (e) => lireJson<{ data: Station[] }>(
    `${API}/referentiel/stations?bbox=${e.map((v) => v.toFixed(4)).join(',')}&en_service=true&format=json&size=500&fields=code_station,libelle_station,libelle_cours_eau,longitude_station,latitude_station`, 'Hub’Eau'), 2)) {
    for (const s of data) {
      const ici = proche([s.longitude_station, s.latitude_station]);
      if (ici) stations.set(s.code_station, { ...s, ...ici });
    }
  }
  const depuis = new Date(Date.now() - JOURS * 24 * HEURE).toISOString().slice(0, 19);
  const mesurer = async (code: string, grandeur: 'Q' | 'H') => resumerMesures((await lireJson<{ data: Mesure[] }>(
    `${API}/observations_tr?code_entite=${code}&grandeur_hydro=${grandeur}&timestep=60&size=2000&date_debut_obs=${depuis}Z&fields=date_obs,resultat_obs`, 'Hub’Eau')).data);
  const pres = [...stations.values()].sort((a, b) => a.ecart - b.ecart).slice(0, MAX_STATIONS);
  let pannes = 0;
  const lues = await parLots(pres, async (s): Promise<Riviere[]> => {
    try {
      // Le débit parle mieux que la hauteur, dont le zéro change d'une station à l'autre.
      const debit = await mesurer(s.code_station, 'Q');
      const m = debit ?? (await mesurer(s.code_station, 'H'));
      return m ? [{
        id: s.code_station, nom: s.libelle_station.replace(/ - [^-]*$/, ''), cours: s.libelle_cours_eau ?? '', grandeur: debit ? 'debit' : 'hauteur',
        position: [s.longitude_station, s.latitude_station], d: Math.round(s.d), ecart: Math.round(s.ecart), ...m,
      }] : [];
    } catch (e) {
      noter('station de rivière', e);
      pannes++;
      return [];
    }
  }, 3);
  // Aucune réponse n'est une panne, pas « aucune rivière mesurée ».
  if (pannes && pannes === pres.length) throw new Error('Hub’Eau ne répond pas');
  return { luLe: Date.now(), stations: lues.flat().sort((a, b) => a.d - b.d) };
}
