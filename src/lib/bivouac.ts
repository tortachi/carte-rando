// Dormir sous la tente : ce que l'on sait des règles à un endroit du parcours, et où poser un bivouac.
import type { PoiSurTrace, Position, Parties, Randonnee, Reglages } from '../types';
import { ajouterJours } from './dates';
import { candidats, estBivouac, estCamping, proposerNuits, PREFIXE_BIVOUAC } from './etapes';
import { longueur, positionA } from './geo';
import { echappatoires, pointsEau } from './lieux';
import { inclinaison } from './pentes';
import { reglesDe, titreZone } from './reglementation';
import { reglesLocales } from './reglesLocales';
import type { Relief } from './relief';
import { tempsRetour } from './secours';
import { formaterDuree, tempsRestant } from './temps';
import { enFrance } from './territoires';

export interface Avis {
  /** « libre » : aucune interdiction connue, ce qui ne vaut pas permission. */
  etat: 'permis' | 'libre' | 'verifier' | 'interdit';
  texte: string;
  lien?: string;
}

export const TITRES_AVIS: Record<Avis['etat'], string> = {
  permis: '⛺ Bivouac permis', libre: '⛺ Pas d’interdiction connue', verifier: '⚠ Règles à vérifier', interdit: '⛔ Bivouac interdit',
};

const PAS_M = 1000;
/** Eau comptée comme proche, le long du parcours. */
const EAU_M = 1500;
const VILLAGE_M = 500;
/** Au-delà, une route ne peut pas être à moins d'une heure à pied. */
const LOIN_M = 8000;
const PLAT_DEGRES = 8;
const RAD = Math.PI / 180;

const dansCadre = ([lon, lat]: Position, [o, s, e, n]: [number, number, number, number]) => lon >= o && lon <= e && lat >= s && lat <= n;
const BELLE_ILE: [number, number, number, number] = [-3.28, 47.26, -3.03, 47.41];
/** Au nord de l'Angleterre et de l'Irlande : le droit de camper est propre à l'Écosse. */
const ECOSSE: [number, number, number, number] = [-8.8, 55.85, -0.6, 61];

export const REGLE_FRANCE = 'En France, une nuit est en général admise avec l’accord du propriétaire, sauf au bord de la mer, dans un site classé ou inscrit, près d’un monument historique, à moins de 200 m d’un captage d’eau, ou si la commune l’interdit.';
const GRAVITE: Avis['etat'][] = ['permis', 'libre', 'verifier', 'interdit'];

type PourAvis = Parties<'ligne' | 'profil' | 'zones' | 'sorties' | 'depart' | 'nuits'>;

/** Marche jusqu'à la limite de la zone ou à la route connue la plus proche, en heures. */
function heuresDAcces(rando: Parties<'sorties' | 'profil'>, d: number, passage: { de: number; a: number }, reglages: Reglages): number {
  const proches = (rando.sorties ?? []).filter((s) => Math.abs(s.d - d) < LOIN_M);
  return Math.min(
    tempsRestant(rando.profil, d, passage.a, reglages).heures,
    tempsRetour(rando.profil, d, passage.de, reglages).heures,
    echappatoires(proches, rando.profil, d, reglages)[0]?.heures ?? Infinity,
  );
}

/** Jours où l'on peut dormir en route, large : les nuits ne sont pas encore choisies quand on cherche où les passer. */
export function joursPossibles(rando: Parties<'depart' | 'nuits' | 'ligne'>): string[] | null {
  if (!rando.depart) return null;
  const jours = Math.max(rando.nuits.length, Math.ceil(longueur(rando.ligne) / 10_000)) + 1;
  return Array.from({ length: jours }, (_, i) => ajouterJours(rando.depart!, i));
}

function avisLocaux(rando: PourAvis, d: number, ici: Position, reglages: Reglages): Avis[] {
  return reglesLocales(ici, joursPossibles(rando)).map(({ nom, tente, texte, lien }): Avis => {
    const dire = `${nom} : ${texte}`;
    if (tente !== 'une-heure') return { etat: tente, texte: dire, lien };
    if (!rando.sorties) return { etat: 'verifier', texte: `${dire} Routes proches pas encore lues.`, lien };
    const h = echappatoires(rando.sorties.filter((s) => Math.abs(s.d - d) < LOIN_M), rando.profil, d, reglages)[0]?.heures ?? Infinity;
    return h < 1
      ? { etat: 'interdit', texte: `${dire} Ici, une route est à ${formaterDuree(h)} de marche.`, lien }
      : { etat: 'permis', texte: `${dire} Ici, la route connue la plus proche est à ${h === Infinity ? 'plus d’une heure' : formaterDuree(h)} de marche.`, lien };
  });
}

/** Le plus sévère de ce qui s'applique au kilomètre demandé. */
export function avisBivouac(rando: PourAvis, d: number, reglages: Reglages): Avis {
  const ici = positionA(rando.ligne, d);
  if (dansCadre(ici, BELLE_ILE)) return { etat: 'interdit', texte: 'Interdit sur toute l’île : dormez au camping, et réservez.', lien: 'https://www.ffrandonnee.fr/s-informer/actualites/dans-le-morbihan-belle-ile-en-mer-souffre-de-la-surfrequentation-des-randonneurs' };
  if (dansCadre(ici, ECOSSE)) return { etat: 'permis', texte: 'Permis en Écosse avec une petite tente, à peu de personnes, deux ou trois nuits au plus, loin des maisons, des routes, des cultures et du bétail.', lien: 'https://www.outdooraccess-scotland.scot/practical-guide-all/camping' };
  if (!enFrance(ici)) return { etat: 'verifier', texte: 'Règles de ce pays inconnues de l’appli.' };
  const locaux = avisLocaux(rando, d, ici, reglages);
  const interdit = locaux.find((a) => a.etat === 'interdit');
  if (interdit) return interdit;
  if (!rando.zones) return { etat: 'verifier', texte: 'Zones réglementées pas encore lues : touchez « Actualiser les données ».' };

  const avis = rando.zones.flatMap((z): Avis[] => {
    const passage = z.passages.find((p) => d >= p.de - 50 && d <= p.a + 50);
    if (!passage) return [];
    const { bivouac, tente, lien } = reglesDe(z);
    const nom = titreZone(z);
    if (z.type === 'integrale') return [{ etat: 'interdit', texte: `${nom} : accès réglementé.`, lien }];
    if (!bivouac || !tente) return [{ etat: 'verifier', texte: `${nom} : règles à lire sur la page officielle.`, lien }];
    const texte = `${nom} : ${bivouac}.`;
    if (tente !== 'une-heure') return [{ etat: tente, texte, lien }];
    const h = heuresDAcces(rando, d, passage, reglages);
    if (h < 1) return [{ etat: 'interdit', texte: `${texte} Ici, une route ou la limite de la zone est à ${formaterDuree(h)} de marche.`, lien }];
    if (!rando.sorties) return [{ etat: 'verifier', texte: `${texte} Routes proches pas encore lues.`, lien }];
    return [{ etat: 'permis', texte: `${texte} Ici, l’accès connu le plus proche est à ${h === Infinity ? 'plus d’une heure' : formaterDuree(h)} de marche.`, lien }];
  });
  avis.push(...locaux);
  avis.sort((a, b) => GRAVITE.indexOf(b.etat) - GRAVITE.indexOf(a.etat));
  return avis[0] ?? { etat: 'libre', texte: REGLE_FRANCE };
}

/** Un endroit à peu près plat à moins de 60 m ; vrai si le relief n'est pas connu. */
function platAutour(relief: Relief | null, [lon, lat]: Position): boolean {
  if (!relief) return true;
  let connu = false;
  for (let k = 0; k <= 8; k++) {
    const m = k === 8 ? 0 : 60;
    const pente = inclinaison(relief, [lon + (m * Math.sin(k * 45 * RAD)) / (111_320 * Math.cos(lat * RAD)), lat + (m * Math.cos(k * 45 * RAD)) / 111_320]);
    if (!pente) continue;
    connu = true;
    if (pente.degres <= PLAT_DEGRES) return true;
  }
  return !connu;
}

/** Point de bivouac au kilomètre demandé, avec l'eau connue la plus proche. */
export function creerBivouac(rando: Randonnee, d: number, eaux = pointsEau(rando.pois, rando.lieux)): PoiSurTrace {
  const eau = eaux.filter((e) => Math.abs(e.d - d) <= EAU_M).sort((a, b) => Math.abs(a.d - d) - Math.abs(b.d - d))[0];
  const ou = eau && Math.round(Math.abs(eau.d - d) / 100) * 100;
  return {
    id: `${PREFIXE_BIVOUAC}${Math.round(d)}`, nom: `Bivouac au km ${(d / 1000).toFixed(1).replace('.', ',')}`, type: 'refuge',
    detail: `bivouac · ${eau ? `eau ${ou ? `${ou} m ${eau.d < d ? 'avant' : 'après'}` : 'sur place'}` : 'pas d’eau connue à moins de 1,5 km : arrivez avec la vôtre'}`,
    position: positionA(rando.ligne, d), d, ecart: 0,
  };
}

/** Endroits où une nuit sous la tente semble possible : ni interdits, ni trop en pente, ni dans un village. */
export function emplacements(rando: Randonnee, reglages: Reglages, relief: Relief | null): PoiSurTrace[] {
  const total = longueur(rando.ligne);
  const eaux = pointsEau(rando.pois, rando.lieux);
  // Près de l'eau d'abord, puis de kilomètre en kilomètre là où il n'y en a pas.
  const lieux: number[] = [];
  const ajouter = (d: number, ecart: number) => d > PAS_M / 2 && d < total - PAS_M / 2 && !lieux.some((x) => Math.abs(x - d) < ecart) && lieux.push(d);
  eaux.forEach((e) => ajouter(e.d, PAS_M / 2));
  for (let d = PAS_M; d < total; d += PAS_M) ajouter(d, PAS_M / 2);
  return lieux
    .filter((d) => !(rando.commerces ?? []).some((c) => Math.abs(c.d - d) < VILLAGE_M))
    .filter((d) => platAutour(relief, positionA(rando.ligne, d)) && avisBivouac(rando, d, reglages).etat !== 'interdit')
    .sort((a, b) => a - b)
    .map((d) => creerBivouac(rando, d, eaux));
}

/** Ce qu'on préfère, à durée égale : camping, bivouac sans interdiction près de l'eau, le reste, puis un refuge. */
export const preferenceTente = (rando: Randonnee, reglages: Reglages) => {
  const vus = new Map<string, number>();
  return (p: PoiSurTrace): number => {
    if (estCamping(p) && !estBivouac(p)) return 0;
    if (!estBivouac(p)) return 3;
    const deja = vus.get(p.id);
    if (deja !== undefined) return deja;
    // L'identifiant porte la distance depuis le départ : `p.d` peut être compté depuis l'étape en cours.
    const { etat } = avisBivouac(rando, Number(p.id.slice(PREFIXE_BIVOUAC.length)), reglages);
    const m = (p.detail.includes('pas d’eau') ? 1 : 0) + { permis: 0, libre: 0.2, verifier: 2, interdit: 10 }[etat];
    vus.set(p.id, m);
    return m;
  };
};

/** Les points de la rando, avec en plus ceux que `nuits` utilise parmi `nouveaux` ; les bivouacs inutilisés s'effacent. */
export function garderBivouacs(pois: PoiSurTrace[], nouveaux: PoiSurTrace[], nuits: string[]): PoiSurTrace[] {
  const gardes = new Map([...nouveaux, ...pois].filter((p) => estBivouac(p) && nuits.includes(p.id)).map((p) => [p.id, p]));
  return [...pois.filter((p) => !estBivouac(p)), ...gardes.values()].sort((a, b) => a.d - b.d);
}

/** Nuits proposées à qui dort sous la tente. */
export function proposerTente(rando: Randonnee, reglages: Reglages, relief: Relief | null): { nuits: string[]; depasse: boolean; pois: PoiSurTrace[] } {
  const total = longueur(rando.ligne);
  const nouveaux = emplacements(rando, reglages, relief);
  const choix = candidats([...rando.pois.filter((p) => !estBivouac(p)), ...nouveaux], total);
  const r = proposerNuits(rando.profil, choix, total, reglages, preferenceTente(rando, reglages));
  return { ...r, pois: garderBivouacs(rando.pois, nouveaux, r.nuits) };
}
