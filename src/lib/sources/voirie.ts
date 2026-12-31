// Routes de la BD TOPO : parties marchées sur une route passante ou un chemin privé, et routes d'accès fermées l'hiver.
import type { Position, Voirie } from '../../types';
import { distance, longueur } from '../geo';
import { creerPassages, suivreVoies } from '../surLigne';
import { degresLat, degresLon, emprises, lireCouche, parLots, sommets, type Entite } from './bdtopo';

/** Importance 5 : dessertes et petites routes de hameau, où l'on croise peu de voitures. */
const FILTRE = "((nature IN ('Route à 1 chaussée','Route à 2 chaussées') AND importance IN ('1','2','3','4') AND urbain = false) OR acces_pieton = 'Restreint aux ayants droit')";
const CHAMPS = 'cleabs,nature,importance,urbain,acces_pieton,cpx_numero,geometrie';
/** Le tracé suit la route à cette distance au plus : un sentier à côté n'est pas la route. */
const ECART_M = 12;
const MIN_M = 100;
/** Autour de chaque bout : au-delà, la route fermée n'est sans doute pas celle par où l'on vient. */
const RAYON_M = 12_000;
const MAX_PAR_BOUT = 4;

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** « M12D15 » → « 15 décembre » ; « 31 mai » reste tel quel. */
const dire = (v: string): string => {
  const m = /^M(\d{1,2})(?:D(\d{1,2}))?$/.exec(v.trim());
  return m ? [m[2] && (Number(m[2]) === 1 ? '1er' : Number(m[2])), MOIS[Number(m[1]) - 1]].filter(Boolean).join(' ') : v.trim().slice(0, 30).replace(/^0?1 (?=\D)/, '1er ');
};

const entreDates = (a: string, b: string): string => {
  const [x, y] = [dire(a), dire(b)];
  return `${/^\d/.test(x) ? 'du' : /^[ao]/.test(x) ? 'd’' : 'de'}${/^[ao]/.test(x) ? '' : ' '}${x} ${/^\d/.test(y) ? 'au' : 'à'} ${y}`;
};

/** Fermeture écrite par l'IGN, en clair ; null si ce n'en est pas une (péage d'été, par exemple). */
export function lirePeriode(brut: unknown): string | null {
  if (typeof brut !== 'string' || !brut) return null;
  let l: Record<string, unknown>[];
  try {
    const x: unknown = JSON.parse(brut);
    l = (Array.isArray(x) ? x : [x]).filter((y): y is Record<string, unknown> => typeof y === 'object' && y !== null);
  } catch {
    return /hiver/i.test(brut) ? 'l’hiver' : null;
  }
  for (const p of l) {
    const [cycle, periode, restriction, debut, fin] = [p.cycle, p.periode, p.restriction, p.debut, p.fin].map((v) => (typeof v === 'string' ? v : ''));
    const bornes = /^(M[\dD]+)-(M[\dD]+)$/.exec(periode!);
    if (/péage/i.test(restriction!) || !(/hiver/i.test(`${cycle} ${periode}`) || /ferm|interdit/i.test(`${restriction} ${periode}`))) continue;
    if (debut && fin) return entreDates(debut, fin);
    if (bornes) return entreDates(bornes[1]!, bornes[2]!);
    return 'l’hiver';
  }
  return null;
}

export function trierRoutes(entites: Entite[], ligne: Position[]): Pick<Voirie, 'routes' | 'prives'> {
  const voies = entites.flatMap(({ properties: p, geometry }) => (geometry ? [{ points: sommets(geometry.coordinates), valeur: { prive: p.acces_pieton === 'Restreint aux ayants droit', nom: typeof p.cpx_numero === 'string' ? p.cpx_numero : '' } }] : []));
  const routes = creerPassages<Voirie['routes'][number]>();
  const prives = creerPassages<Voirie['prives'][number]>();
  suivreVoies(ligne, voies, (d, _pas, [v]) => {
    if (!v) return;
    if (v.prive) prives.noter('', d, () => ({ de: d, a: d }));
    else routes.noter(v.nom, d, () => ({ de: d, a: d, nom: v.nom }));
  }, ECART_M);
  const propre = <P extends { de: number; a: number }>(l: P[]) => l.filter((x) => x.a - x.de >= MIN_M).map((x) => ({ ...x, de: Math.round(x.de), a: Math.round(x.a) })).sort((x, y) => x.de - y.de);
  return { routes: propre(routes.passages), prives: propre(prives.passages) };
}

/** Une ligne par route et par période, la plus proche du bout d'abord. */
export function trierHiver(entites: Entite[], point: Position, bout: 'depart' | 'arrivee'): Voirie['hiver'] {
  const parNom = new Map<string, Voirie['hiver'][number]>();
  for (const { properties: p, geometry } of entites) {
    const periode = lirePeriode(p.periode_de_fermeture);
    if (!periode || !geometry) continue;
    const nom = typeof p.cpx_numero === 'string' && p.cpx_numero ? p.cpx_numero : 'route sans numéro';
    for (const position of sommets(geometry.coordinates)) {
      const vol = Math.round(distance(point, position));
      if (vol <= RAYON_M && vol < (parNom.get(nom)?.vol ?? Infinity)) parNom.set(nom, { bout, nom, periode, vol, position });
    }
  }
  return [...parNom.values()].sort((a, b) => a.vol - b.vol).slice(0, MAX_PAR_BOUT);
}

async function hiverAutour(point: Position, bout: 'depart' | 'arrivee'): Promise<Voirie['hiver']> {
  const [x, y] = [degresLon(RAYON_M, point[1]), degresLat(RAYON_M)];
  return trierHiver(await lireCouche('troncon_de_route', [point[0] - x, point[1] - y, point[0] + x, point[1] + y], 'periode_de_fermeture IS NOT NULL', 'cleabs,cpx_numero,periode_de_fermeture,geometrie'), point, bout);
}

export async function voirieLeLong(ligne: Position[]): Promise<Voirie> {
  const [debut, fin] = [ligne[0]!, ligne.at(-1)!];
  // L'arrivée d'une boucle est son départ.
  const boucle = longueur(ligne) > 0 && distance(debut, fin) < 1000;
  const [lots, depart, arrivee] = await Promise.all([
    parLots(emprises(ligne, 30), (e) => lireCouche('troncon_de_route', e, FILTRE, CHAMPS)),
    hiverAutour(debut, 'depart'),
    boucle ? Promise.resolve([]) : hiverAutour(fin, 'arrivee'),
  ]);
  return { ...trierRoutes(lots.flat(), ligne), hiver: [...depart, ...arrivee] };
}
