// Combien de trains s'arrêtent vraiment dans une gare : l'IGN garde celles où plus rien ne passe.
import type { Desserte, Position, Transport } from '../types';
import { distance } from './geo';

/** Trains en semaine, le samedi, le dimanche, cars en semaine, dernier départ en minutes ; rien : gare ouverte, horaires inconnus. */
type Gare = [lon: number, lat: number, ...([semaine: number, samedi: number, dimanche: number, cars: number, dernier: number | null] | [])];
interface Fichier { publieLe: string; du: string; au: string; gares: Gare[] }

/** L'IGN place la gare au milieu de son emprise, la SNCF sur le quai. */
const MEME_GARE_M = 700;

/** L'Île-de-France et la ligne de Gisors ont leurs propres horaires, absents de ce fichier : une gare inconnue n'y est pas fermée. */
const horairesAbsents = ([lon, lat]: Position): boolean => lon > 1.4 && lon < 3.6 && lat > 48.1 && lat < 49.4;

let lu: Promise<Fichier> | undefined;
const lire = (): Promise<Fichier> => {
  lu ??= import('../donnees/gares.json').then((m) => m.default as unknown as Fichier);
  lu.catch(() => (lu = undefined));
  return lu;
};

function chercher({ gares, du, au }: Fichier, p: Position): Desserte | undefined {
  let pres: Gare | undefined;
  let m = MEME_GARE_M;
  for (const g of gares) {
    if (Math.abs(g[1] - p[1]) > 0.01) continue;
    const ici = distance([g[0], g[1]], p);
    if (ici < m) [pres, m] = [g, ici];
  }
  if (!pres && horairesAbsents(p)) return undefined;
  if (!pres) return { trains: [0, 0, 0], cars: 0, du, au };
  if (pres.length === 2) return undefined;
  const [, , semaine, samedi, dimanche, cars, dernier] = pres;
  return { trains: [semaine, samedi, dimanche], cars, du, au, ...(dernier === null ? {} : { dernier }) };
}

/** Gares de France avec leur desserte ; les autres transports ne changent pas. */
export async function avecDesserte(liste: Transport[]): Promise<Transport[]> {
  if (!liste.some((t) => t.type === 'train')) return liste;
  const f = await lire().catch(() => null);
  if (!f) return liste;
  return liste.map((t) => {
    const desserte = t.type === 'train' ? chercher(f, t.position) : undefined;
    return desserte ? { ...t, desserte } : t;
  });
}

/** Une gare où aucun train de la SNCF n'est prévu : à ne pas proposer en premier. */
export const sansTrain = (t: Pick<Transport, 'type' | 'desserte'>): boolean => t.type === 'train' && t.desserte !== undefined && !t.desserte.trains.some(Boolean);

const jourMois = (date: string): string => new Date(`${date}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const heure = (m: number): string => `${Math.floor(m / 60) % 24} h ${String(m % 60).padStart(2, '0')}`;
const nombre = (n: number): string => (n === 0 ? 'aucun' : n < 1 ? 'moins d’un' : String(n));

export function direDesserte(d: Desserte): string {
  const [semaine, samedi, dimanche] = d.trains;
  const cars = d.cars ? `environ ${nombre(d.cars)} car${d.cars >= 2 ? 's' : ''} SNCF par jour en semaine` : '';
  if (!d.trains.some(Boolean)) return `⚠ Aucun train SNCF du ${jourMois(d.du)} au ${jourMois(d.au)}${cars ? `, mais ${cars}` : ' : fermée, ouverte en saison, ou desservie par une autre compagnie'}`;
  const trous = [!semaine && 'en semaine', !samedi && 'le samedi', !dimanche && 'le dimanche'].filter(Boolean);
  return `Trains par jour, tous sens : ${nombre(semaine)} en semaine, ${nombre(samedi)} le samedi, ${nombre(dimanche)} le dimanche${d.dernier === undefined ? '' : ` · dernier vers ${heure(d.dernier)} en semaine`}${cars && ` · et ${cars}`}${trous.length ? ` · ⚠ rien ${trous.join(' ni ')}` : ''}`;
}
