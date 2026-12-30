// Partir de la gare : ajoute au parcours le chemin à pied entre une gare et le départ, ou entre l'arrivée et une gare.
import { noter } from './erreurs';
import type { PointProfil, Position, Randonnee, Transport } from '../types';
import { sansTrain } from './desserte';
import { profilIgn } from './elevation';
import { estBivouac } from './etapes';
import { distance, longueur } from './geo';
import { hebergementsLeLong } from './sources/logements';
import { cheminAPied } from './sources/transports';
import { formaterDistance } from './temps';

/** Plus près, la gare est au bord du parcours : rien à ajouter. */
const MIN_M = 200;

export interface GareReliable {
  gare: Transport;
  /** Marche jusqu'au bout du parcours concerné, en mètres. */
  pied: number;
}

/** Gares que l'on peut relier à pied à chaque bout ; une boucle finit où elle commence. */
export function garesARelier(rando: Pick<Randonnee, 'ligne' | 'gares'>): { depart: GareReliable[]; arrivee: GareReliable[] } {
  const boucle = distance(rando.ligne[0]!, rando.ligne.at(-1)!) < 1000;
  const pour = (cle: 'depart' | 'arrivee') => (rando.gares ?? []).map((gare) => ({ gare, pied: gare[cle]?.pied ?? 0 })).filter((g) => g.pied > MIN_M).sort((a, b) => Number(sansTrain(a.gare)) - Number(sansTrain(b.gare)) || a.pied - b.pied);
  const depart = pour('depart');
  return { depart, arrivee: boucle ? depart : pour('arrivee') };
}

export interface Bout {
  ligne: Position[];
  profil: PointProfil[];
}

/** Met bout à bout des chemins et leurs profils : les distances suivent. */
export function enchainer(bouts: Bout[]): Bout {
  const ligne: Position[] = [];
  const profil: PointProfil[] = [];
  for (const b of bouts) {
    // Le petit trou entre deux bouts compte dans la longueur du tracé, donc aussi dans le profil.
    const debut = ligne.length ? longueur(ligne) + distance(ligne.at(-1)!, b.ligne[0]!) : 0;
    // Un par un : un long GPX dépasse le nombre d'arguments permis à « push(...) ».
    for (const p of ligne.length && distance(ligne.at(-1)!, b.ligne[0]!) < 0.5 ? b.ligne.slice(1) : b.ligne) ligne.push(p);
    for (const p of b.profil) profil.push({ d: p.d + debut, alt: p.alt });
  }
  return { ligne, profil };
}

/** Nouvelle rando, de gare à gare. L'ancienne n'est pas touchée. */
export async function relier(rando: Randonnee, depart: Transport | undefined, arrivee: Transport | undefined): Promise<Randonnee> {
  const chemin = async (de: Position, a: Position): Promise<Bout> => {
    const c = await cheminAPied(de, a);
    if (!c) throw new Error('Pas de chemin à pied.');
    return { ligne: c.ligne, profil: await profilIgn(c.ligne) };
  };
  const [avant, apres] = await Promise.all([
    depart && chemin(depart.position, rando.ligne[0]!),
    arrivee && chemin(rando.ligne.at(-1)!, arrivee.position),
  ]);
  const milieu: Bout = { ligne: rando.ligne, profil: rando.profil };
  const { ligne, profil } = enchainer([...(avant ? [avant] : []), milieu, ...(apres ? [apres] : [])]);
  const decalage = avant ? longueur(avant.ligne) + distance(avant.ligne.at(-1)!, rando.ligne[0]!) : 0;
  const anciens = rando.pois.map((p) => ({ ...p, d: p.d + decalage }));
  const lus = await hebergementsLeLong(ligne, anciens).catch((e) => (noter('refuges de gare à gare', e), null));
  const pois = lus ? [...lus.pois, ...anciens.filter(estBivouac)].sort((a, b) => a.d - b.d) : anciens;
  const nom = rando.nom.replace(/ \([\d\s,.]+ k?m\)$/, '');
  const { depart: jour, heureDepart, gr, sac, sacPerso, origine } = rando;
  return {
    id: Date.now().toString(36), creeLe: Date.now(), nom: `${nom} (${formaterDistance(longueur(ligne))})`,
    ligne, profil, pois, nuits: rando.nuits.filter((n) => pois.some((p) => p.id === n)),
    manques: rando.manques.filter((m) => m === 'relief' || !lus),
    ...(jour ? { depart: jour } : {}), ...(heureDepart ? { heureDepart } : {}), ...(gr ? { gr } : {}), ...(sac ? { sac } : {}), ...(sacPerso ? { sacPerso } : {}), ...(origine ? { origine } : {}),
    releves: lus ? { refuges: Date.now(), ...(lus.ignLu ? { logements: Date.now() } : {}) } : { ...(rando.releves?.refuges ? { refuges: rando.releves.refuges } : {}) },
  };
}
