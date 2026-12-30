// Arrêtés municipaux et consignes de bivouac hors des parcs nationaux : Belledonne et Morvan.
// Contours dans `donnees/bivouac.json` : cartes annexées aux arrêtés, calées sur les lacs et refuges de l'IGN (quelques dizaines de mètres
// près), lacs et communes de la BD TOPO, parc du Morvan du Patrinat. À relire une fois par an.
import contours from '../donnees/bivouac.json';
import type { Position, Randonnee } from '../types';
import { distance, echantillonner, longueur, projeter } from './geo';
import { dedans } from './sources/zones';

export const REGLES_LOCALES_RELEVEES_LE = '2026-12-30';

export interface RegleLocale {
  nom: string;
  /** « une-heure » : toléré à plus d'une heure de marche des routes. */
  tente: 'interdit' | 'verifier' | 'libre' | 'une-heure';
  texte: string;
  lien: string;
}
interface Secteur extends RegleLocale {
  forme: Position[] | { centre: Position };
  /** Distance au contour jusqu'où la règle est appliquée. */
  marge: number;
  /** Mois et jours inclus ; toute l'année sinon. */
  saison?: [de: string, a: string];
}

const c = contours as unknown as Record<keyof typeof contours, Position[]>;
const ARRETE_CHAMROUSSE = 'https://www.chamrousse.com/medias/images/info_pages/arrete-municipal-chamrousse-reglementation-lac-achard-3301-3301-3301.pdf';
const ARRETE_REVEL = 'https://www.chamrousse.com/medias/documents/Enviro/Chamrousse_arrete_municipal_revel_interdiction_bivouac_alpage_Pra_montagne_isere_alpes_france.pdf';
const MANUEL_BELLEDONNE = 'https://www.chamrousse.com/medias/images/info_pages/manuel-du-bivouac-en-belledonne-3291.pdf';
const FICHE_MORVAN = 'https://decibelles-data.media.tourinsoft.eu/upload/pnr-m-bivouac-descriptif-master-print-vf-2-.pdf';
/** Largeur du trait et du calage des cartes scannées. */
const FLOU_M = 100;

const chamrousse = (nom: string, forme: Position[]): Secteur => ({
  nom, forme, marge: FLOU_M, saison: ['05-01', '10-30'], tente: 'interdit', lien: ARRETE_CHAMROUSSE,
  texte: 'bivouac interdit du 1er mai au 30 octobre, camping et feux toute l’année (arrêté de Chamrousse du 21 juin 2023). Les lacs Robert, plus au nord, l’acceptent de 19 h à 9 h.',
});
/** Interdit sur la rive ; le périmètre exact n'est pas publié avec la fiche du parc. */
const lac = (nom: string, forme: Position[], texte: string): Secteur[] => [
  { nom, forme, marge: 200, tente: 'interdit', lien: FICHE_MORVAN, texte },
  { nom, forme, marge: 1000, tente: 'verifier', lien: FICHE_MORVAN, texte: `${texte} L’étendue exacte est à demander à la mairie ou au parc.` },
];

const SECTEURS: Secteur[] = [
  chamrousse('Lac Achard et Arselle', c.ens),
  chamrousse('Secteur de l’Infernet', c.infernet),
  {
    nom: 'Plaine de la Pra, lacs Merlat et Claret', forme: c.pra, marge: FLOU_M, tente: 'interdit', lien: ARRETE_REVEL,
    texte: 'bivouac interdit (arrêté de Revel du 17 juillet 2018 ; d’après le manuel de 2023, du 14 juillet au 31 août dans la plaine, toute l’année au bord des lacs). Le gardien du refuge de la Pra indique les emplacements admis.',
  },
  { nom: 'Commune de Revel', forme: c.revel, marge: 0, tente: 'une-heure', lien: ARRETE_REVEL, texte: 'toléré de 19 h à 9 h, à plus d’une heure de marche des routes, hors zones humides ; feux interdits sur l’alpage (arrêté du 17 juillet 2018).' },
  { nom: 'Chalet du Bout', forme: { centre: [6.10962, 45.33282] }, marge: 300, tente: 'interdit', lien: MANUEL_BELLEDONNE, texte: 'bivouac interdit autour du chalet (commune du Haut-Bréda, manuel du bivouac de 2023).' },
  ...([[6.10962, 45.33282], [6.123, 45.36463]] as Position[]).map((centre): Secteur => ({
    nom: 'Espaces naturels sensibles du Haut-Bréda', forme: { centre }, marge: 1000, tente: 'verifier', lien: MANUEL_BELLEDONNE,
    texte: 'bivouac interdit dans une partie du secteur, dont le contour n’est pas publié : demandez à la mairie du Haut-Bréda.',
  })),
  ...lac('Lac des Settons', c.settons, 'site classé, où le bivouac est interdit.'),
  ...lac('Lac de Saint-Agnan', c.saintAgnan, 'réserve d’eau potable, camping interdit autour du lac (arrêté préfectoral du 19 juin 1967).'),
  ...lac('Lac de Pannecière', c.panneciere, 'réserve d’eau potable, camping interdit dans le périmètre de protection (arrêté de 2012).'),
  ...lac('Lac de Chamboux', c.chamboux, 'réserve d’eau potable : ni camping ni bivouac à moins de 200 m du captage.'),
  { nom: 'Lac de Chaumeçon', forme: c.chaumecon, marge: 300, tente: 'verifier', lien: FICHE_MORVAN, texte: 'pas d’arrêté, mais bivouac déconseillé par le parc côté Plainefas (Saint-Martin-du-Puy).' },
  { nom: 'Parc du Morvan', forme: c.morvan, marge: 0, tente: 'libre', lien: FICHE_MORVAN, texte: 'bivouac admis pour une nuit, petite tente montée au coucher du soleil et rangée à son lever, avec l’accord du propriétaire ; interdit dans les tourbières de la réserve et là où une commune l’affiche.' },
  {
    // Contour grossier, dans le massif : il ne porte que le rappel général.
    nom: 'Belledonne', marge: 0, tente: 'libre', lien: MANUEL_BELLEDONNE,
    forme: [[5.8, 45.07], [5.95, 45.09], [6.06, 45.16], [6.1, 45.22], [6.16, 45.3], [6.25, 45.4], [6.33, 45.52], [6.28, 45.54], [6.13, 45.45], [6.03, 45.33], [5.93, 45.23], [5.83, 45.13]],
    texte: 'bivouac admis de 19 h à 9 h, hors propriétés privées, troupeaux et captages d’eau ; feu interdit à moins de 200 m des forêts. Demandez aux gardiens et aux bergers où vous poser.',
  },
];

const boites = SECTEURS.map(({ forme, marge }) => {
  const pts = 'centre' in forme ? [forme.centre] : forme;
  const [mx, my] = [marge / 70_000, marge / 111_000];
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  return [Math.min(...xs) - mx, Math.min(...ys) - my, Math.max(...xs) + mx, Math.max(...ys) + my] as const;
});

function concerne({ forme, marge }: Secteur, p: Position): boolean {
  if ('centre' in forme) return distance(forme.centre, p) <= marge;
  return dedans(p, [forme]) || (marge > 0 && projeter([...forme, forme[0]!], p).ecart <= marge);
}

/** Sans date, ou si le séjour touche la saison, l'interdiction vaut. */
function enSaison(saison: Secteur['saison'], jours: string[] | null): boolean {
  if (!saison || !jours) return true;
  return jours.some((j) => j.slice(5) >= saison[0] && j.slice(5) <= saison[1]);
}

/** Règles locales à cet endroit ; `jours` : les nuits possibles, au format AAAA-MM-JJ, ou null si la date est inconnue. */
export function reglesLocales(p: Position, jours: string[] | null): RegleLocale[] {
  const ici = SECTEURS.filter((s, i) => {
    const b = boites[i]!;
    return p[0] >= b[0] && p[1] >= b[1] && p[0] <= b[2] && p[1] <= b[3] && enSaison(s.saison, jours) && concerne(s, p);
  });
  // Le rappel général du massif s'efface devant une règle précise.
  const precises = ici.filter((s) => s.tente !== 'libre');
  return precises.length ? precises : ici;
}

/** Portions du parcours où un texte local interdit de bivouaquer. */
export function interditsLocaux(rando: Pick<Randonnee, 'ligne'>, jours: string[] | null): { regle: RegleLocale; de: number; a: number }[] {
  const PAS = 200;
  const total = longueur(rando.ligne);
  const sortie: { regle: RegleLocale; de: number; a: number }[] = [];
  echantillonner(rando.ligne, PAS).forEach((p, i) => {
    const d = Math.min(i * PAS, total);
    for (const regle of reglesLocales(p, jours).filter((r) => r.tente === 'interdit')) {
      const deja = sortie.findLast((x) => x.regle === regle);
      if (deja && d - deja.a <= 2 * PAS) deja.a = d;
      else sortie.push({ regle, de: d, a: d });
    }
  });
  return sortie;
}
