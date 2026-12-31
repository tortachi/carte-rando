// Autre chemin par les sentiers de l'IGN : contourner un passage délicat ou fermé, ou faire une étape par le bas.
import type { PointProfil, Position } from '../../types';
import { distance, echantillonner, extraire, longueur } from '../geo';
import { altitudeA, tempsRestant } from '../temps';
import { creerProche, emprises, lireCouche, parLots, type Entite } from './bdtopo';
import { CHAMPS, decrire, FILTRE, lireReseau, parcourir, type Allure } from './boucles';

export interface Detour {
  /** Le chemin proposé, du point quitté au point rejoint. */
  ligne: Position[];
  /** Partie du parcours qu'il remplace. */
  de: number;
  a: number;
  metres: number;
  plus: number;
  heures: number;
  haut: number | null;
  /** Ce que demandait la partie remplacée. */
  avant: { metres: number; plus: number; heures: number; haut: number | null };
}

/** Jusqu'où reculer et avancer pour quitter le parcours, puis le rejoindre. */
export const FENETRE_M = 4000;
const SUR_M = 20;
/** Trois points de 10 m : un chemin qui croise le passage n'est pas le passage. */
const CROISE = 3;
const MAX_EN_PLUS_H = 5;
/** Plan B « par le bas » : en dessous, le gain ne vaut pas un autre chemin. */
const PLUS_BAS_M = 150;

export interface Demande {
  /** Passage à éviter, ou étape à refaire par le bas. */
  de: number;
  a: number;
  mode: 'eviter' | 'bas';
}

const plusHaut = (profil: PointProfil[], de: number, a: number): number | null => {
  const alts = [altitudeA(profil, de), ...profil.filter((p) => p.d > de && p.d < a).map((p) => p.alt), altitudeA(profil, a)].filter((x): x is number => x !== null);
  return alts.length ? Math.max(...alts) : null;
};

export function trouverDetour(entites: Entite[], ligne: Position[], profil: PointProfil[], demande: Demande, allure: Allure): Detour | null {
  const total = longueur(ligne);
  const { mode } = demande;
  // Un gué ou une échelle peut n'être qu'un point.
  const [de, a] = mode === 'bas' ? [demande.de, demande.a] : [Math.max(0, demande.de - 20), Math.min(total, demande.a + 20)];
  const [debut, fin] = mode === 'bas' ? [de, a] : [Math.max(0, de - FENETRE_M), Math.min(total, a + FENETRE_M)];
  const reseau = lireReseau(entites);
  const { noeuds, aretes } = reseau;

  // Carrefours du parcours, situés dans cette portion seulement : un aller-retour passe deux fois au même endroit.
  const surPortion = creerProche(extraire(ligne, debut, fin), mode === 'bas' ? 500 : 25);
  const places = noeuds.flatMap((p, n) => {
    const x = surPortion(p);
    return x ? [{ n, d: debut + x.d, ecart: x.ecart }] : [];
  });
  const depart = mode === 'bas'
    ? places.slice().sort((x, y) => x.d - debut + x.ecart - (y.d - debut + y.ecart))[0]
    : places.filter((x) => x.d < de).sort((x, y) => x.d - y.d)[0];
  const arrivee = mode === 'bas'
    ? places.slice().sort((x, y) => fin - x.d + x.ecart - (fin - y.d + y.ecart))[0]
    : places.filter((x) => x.d > a).sort((x, y) => y.d - x.d)[0];
  if (!depart || !arrivee || depart.n === arrivee.n) return null;

  const surPassage = mode === 'eviter' ? creerProche(extraire(ligne, de, a), SUR_M) : () => null;
  const surTrace = creerProche(extraire(ligne, debut, fin), SUR_M);
  const seuil = Math.max(altitudeA(profil, de) ?? 0, altitudeA(profil, a) ?? 0) + 100;
  const suit = aretes.map((e) => {
    const points = echantillonner(e.points, 10);
    return { interdit: points.filter((p) => surPassage(p)).length > CROISE, trace: points.filter((p) => surTrace(p)).length > 0.7 * points.length };
  });
  const poids = (i: number): number => {
    if (mode === 'bas') {
      const alts = aretes[i]!.altitudes.filter((x): x is number => x !== null);
      return alts.length ? 1 + Math.max(0, Math.max(...alts) - seuil) / 100 : 3;
    }
    // Rester sur le parcours autant que possible : on ne contourne que le passage.
    return suit[i]!.interdit ? Infinity : suit[i]!.trace ? 0.7 : 1;
  };
  const prevu = (x: number, y: number) => ({ ...tempsRestant(profil, x, y, allure), haut: plusHaut(profil, x, y) });
  let suite = parcourir(reseau, depart.n, allure, prevu(depart.d, arrivee.d).heures + MAX_EN_PLUS_H, poids, arrivee.n).vers(arrivee.n);
  if (!suite?.length) return null;

  let [ici, quitte, rejoint] = [depart.n, depart.d, arrivee.d];
  if (mode === 'eviter') {
    const d = new Map(places.map((x) => [x.n, x.d]));
    let n = arrivee.n;
    const autre = (i: number, x: number) => (aretes[i]!.a === x ? aretes[i]!.b : aretes[i]!.a);
    // Ce qui reste sur le parcours aux deux bouts ne fait pas partie du détour.
    while (suite.length && suit[suite[0]!]!.trace && d.has(autre(suite[0]!, ici)) && d.get(autre(suite[0]!, ici))! <= de) {
      ici = autre(suite[0]!, ici);
      quitte = d.get(ici)!;
      suite = suite.slice(1);
    }
    while (suite.length && suit[suite.at(-1)!]!.trace && d.has(autre(suite.at(-1)!, n)) && d.get(autre(suite.at(-1)!, n))! >= a) {
      n = autre(suite.at(-1)!, n);
      rejoint = d.get(n)!;
      suite = suite.slice(0, -1);
    }
    if (!suite.length || rejoint <= quitte) return null;
  }
  const { ligne: chemin, metres, plus, heures, haut } = decrire(reseau, ici, suite, allure);
  const { metres: m, plus: p, heures: h, haut: hautPrevu } = prevu(quitte, rejoint);
  if (mode === 'bas' && (haut === null || hautPrevu === null || haut > hautPrevu - PLUS_BAS_M)) return null;
  return { ligne: chemin, de: quitte, a: rejoint, metres, plus, heures, haut, avant: { metres: m, plus: p, heures: h, haut: hautPrevu } };
}

/** Le parcours entier, avec le détour à la place de ce qu'il remplace. */
export function appliquerDetour(ligne: Position[], { ligne: chemin, de, a }: Pick<Detour, 'ligne' | 'de' | 'a'>): Position[] {
  const total = longueur(ligne);
  return [...(de > 1 ? extraire(ligne, 0, de) : []), ...chemin, ...(total - a > 1 ? extraire(ligne, a, total) : [])]
    .filter((p, i, l) => !i || distance(l[i - 1]!, p) > 0.2);
}

export async function chercherDetour(ligne: Position[], profil: PointProfil[], demande: Demande, allure: Allure): Promise<Detour | null> {
  const total = longueur(ligne);
  const autour = demande.mode === 'bas' ? 0 : FENETRE_M;
  const portion = extraire(ligne, Math.max(0, demande.de - autour), Math.min(total, demande.a + autour));
  const lots = await parLots(emprises(portion, demande.mode === 'bas' ? 3500 : 2500), (e) => lireCouche('troncon_de_route', e, FILTRE, CHAMPS));
  return trouverDetour(lots.flat(), ligne, profil, demande, allure);
}
