// Deux randos côte à côte : les mêmes mesures pour chacune, et ce qui n'est pas encore connu dit comme tel.
import type { Randonnee, Reglages } from '../types';
import { avisBivouac } from './bivouac';
import { sansTrain } from './desserte';
import { estBivouac, estCamping } from './etapes';
import { distance, echantillonner, longueur, projeter } from './geo';
import { pointsEau } from './lieux';
import { estRetour } from './passages';
import { longueurPentes } from './pentes';
import { plusLongSansCourses } from './ravitaillement';
import { encoreLa } from './signalements';
import { denivele, formaterDistance, formaterDuree, tempsRestant } from './temps';

export interface Ligne {
  titre: string;
  textes: [string, string];
  /** La plus facile des deux sur ce point ; absent quand c'est une affaire de goût, égal ou inconnu. */
  mieux?: 0 | 1;
}

const INCONNU = 'pas encore lu';
/** Endroits du parcours où l'on regarde la règle de bivouac. */
const SONDAGES = 40;

interface Mesure {
  texte: string;
  /** Valeur à comparer, plus petite = plus facile. */
  cout?: number;
}

const trouEau = (r: Randonnee, total: number): number => {
  const d = [0, ...pointsEau(r.pois, r.lieux).map((p) => p.d), total];
  return Math.max(...d.slice(1).map((x, i) => x - d[i]!));
};

function gare(r: Randonnee, cle: 'depart' | 'arrivee'): Mesure {
  if (!r.gares) return { texte: INCONNU };
  // Une boucle n'a qu'un bout : les gares sont rangées au départ.
  const boucle = distance(r.ligne[0]!, r.ligne.at(-1)!) < 1000;
  const bout = boucle ? 'depart' : cle;
  const g = r.gares.filter((x) => x.type === 'train' && !sansTrain(x) && x[bout]).sort((a, b) => (a[bout]!.pied ?? a[bout]!.vol + 50_000) - (b[bout]!.pied ?? b[bout]!.vol + 50_000))[0];
  if (!g) return { texte: 'aucune à moins de 45 km', cout: 200_000 };
  const { pied, vol } = g[bout]!;
  return pied !== undefined ? { texte: `${g.nom}, ${pied < 200 ? 'sur place' : `${formaterDistance(pied)} à pied`}`, cout: pied } : { texte: `${g.nom}, ${formaterDistance(vol)} à vol d’oiseau`, cout: vol + 50_000 };
}

export function mesurer(r: Randonnee, reglages: Reglages): [titre: string, m: Mesure][] {
  const total = longueur(r.ligne);
  const alt = r.profil.map((p) => p.alt).filter((a) => a !== null);
  const { plus, moins } = denivele(r.profil.map((p) => p.alt));
  const { heures } = tempsRestant(r.profil, 0, total, reglages);
  const nuits = r.pois.filter((p) => p.type === 'refuge' && !estBivouac(p) && !estRetour(p));
  const campings = nuits.filter(estCamping).length;
  const relief = (texte: string): Mesure => ({ texte: alt.length ? texte : INCONNU });
  const eauLue = r.lieux !== undefined;
  const trou = trouEau(r, total);
  const faim = r.commerces && plusLongSansCourses(encoreLa(r.commerces, r.signalements), total);
  const raide = r.pentes && longueurPentes(r.pentes, 'sur');
  const lignes: [string, Mesure][] = [
    ['Distance', { texte: formaterDistance(total) }],
    ['Montée', relief(`+ ${plus} m`)],
    ['Descente', relief(`− ${moins} m`)],
    ['Point le plus haut', relief(`${Math.round(alt.reduce((m, a) => Math.max(m, a), -Infinity))} m`)],
    ['Marche, sans les pauses', relief(formaterDuree(heures))],
    [`Jours, à ${String(reglages.heuresParJour).replace('.', ',')} h par jour`, relief(String(Math.max(1, Math.ceil(heures / reglages.heuresParJour - 0.02))))],
    ['Où dormir', { texte: r.manques.includes('refuges') ? INCONNU : `${nuits.length - campings} refuge${nuits.length - campings > 1 ? 's' : ''} ou gîte${nuits.length - campings > 1 ? 's' : ''}, ${campings} camping${campings > 1 ? 's' : ''}` }],
    ['Plus long sans point d’eau connu', eauLue ? { texte: formaterDistance(trou), cout: trou } : { texte: INCONNU }],
    ['Plus long sans épicerie connue', faim ? { texte: formaterDistance(faim.a - faim.de), cout: faim.a - faim.de } : { texte: INCONNU }],
    // Une partie sans relief connu cacherait des pentes : ne rien conclure.
    ['Terrain raide', raide !== undefined && r.pentes!.couverture > 0.95 ? { texte: raide ? formaterDistance(raide) : 'aucun repéré', cout: raide } : { texte: INCONNU }],
    ['Gare au départ', gare(r, 'depart')],
    ['Gare à l’arrivée', gare(r, 'arrivee')],
  ];
  if (reglages.tente) {
    const interdits = r.zones ? Array.from({ length: SONDAGES }, (_, i) => avisBivouac(r, (total * (i + 0.5)) / SONDAGES, reglages)).filter((a) => a.etat === 'interdit').length / SONDAGES : null;
    lignes.push(['Tente interdite', interdits === null ? { texte: INCONNU } : { texte: interdits ? `${Math.round(interdits * 100)} % du parcours` : 'nulle part, d’après les règles connues', cout: interdits }]);
  }
  return lignes;
}

export function comparer(a: Randonnee, b: Randonnee, reglages: Reglages): Ligne[] {
  const [x, y] = [mesurer(a, reglages), mesurer(b, reglages)];
  return x.map(([titre, m], i) => {
    const n = y[i]![1];
    const mieux = m.cout === undefined || n.cout === undefined || m.texte === n.texte ? undefined : m.cout < n.cout ? 0 : 1;
    return { titre, textes: [m.texte, n.texte], ...(mieux === undefined ? {} : { mieux }) };
  });
}

/** Part de `a` qui suit le même chemin que `b`, de 0 à 1. */
export function partCommune(a: Randonnee, b: Randonnee): number {
  const points = echantillonner(a.ligne, Math.max(100, longueur(a.ligne) / 400));
  return points.filter((p) => projeter(b.ligne, p).ecart < 40).length / points.length;
}
