// Points de vue, curiosités, cols et points d'eau de la BD TOPO, le long du parcours.
import type { CategorieLieu, Lieu, Position } from '../../types';
import { avecPassages } from '../passages';
import { creerProche, emprises, jourDe, lireCouche, parLots, sommets, type Entite } from './bdtopo';

/** Distance au tracé, en mètres, au-delà de laquelle un lieu n'est pas retenu. */
const MARGES: Record<CategorieLieu, number> = { vue: 800, nature: 800, patrimoine: 400, passage: 150, eau: 300 };
const MARGE_MAX = Math.max(...Object.values(MARGES));

const COUCHES: [couche: string, filtre: string][] = [
  ['zone_d_activite_ou_d_interet', "categorie IN ('Culture et loisirs','Religieux')"],
  ['detail_hydrographique', "nature IN ('Cascade','Fontaine','Source','Point d''eau')"],
  ['detail_orographique', "nature IN ('Sommet','Pic','Col','Grotte','Gorge','Cirque')"],
  ['plan_d_eau', "nature IN ('Lac','Glacier, névé') AND toponyme IS NOT NULL"],
];

export function classer(nature: string, detail: string): CategorieLieu | null {
  if (nature === 'Point de vue') return 'vue';
  // Un réservoir est un ouvrage fermé : on ne peut pas s'y servir.
  if (['Fontaine', 'Source', "Point d'eau"].includes(nature)) return detail === 'Réservoir' ? null : 'eau';
  if (['Sommet', 'Pic', 'Col'].includes(nature)) return 'passage';
  if (['Cascade', 'Grotte', 'Gorge', 'Cirque', 'Lac', 'Glacier, névé'].includes(nature)) return 'nature';
  if (detail !== 'Monument aux morts' && /^(Monument|Tombeau|Vestige|Mus[ée]e|[EÉ]comus[ée]e|Culte|Maison du parc|M[ée]galithe|Ch[âa]teau)/.test(nature)) return 'patrimoine';
  return null;
}

const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export function versLieu({ properties: p, geometry }: Entite, proche: ReturnType<typeof creerProche>): Lieu | null {
  const nature = texte(p.nature);
  const detail = texte(p.nature_detaillee);
  const categorie = classer(nature, detail);
  const etat = texte(p.etat_de_l_objet);
  if (!categorie || !geometry || (etat && etat !== 'En service')) return null;
  let position: Position | null = null;
  let ici = { d: 0, ecart: Infinity };
  // Pour un lac ou un bâtiment : l'endroit le plus proche du tracé.
  for (const s of sommets(geometry.coordinates)) {
    const r = proche(s);
    if (r && r.ecart < ici.ecart) [position, ici] = [s, r];
  }
  if (!position || ici.ecart > MARGES[categorie]) return null;
  const importance = Number(p.importance) || 9;
  const majLe = jourDe(p.date_modification) ?? jourDe(p.date_creation);
  const precision = Number(p.precision_planimetrique);
  return {
    id: texte(p.cleabs),
    nom: texte(p.toponyme) || detail || (nature === 'Culte chrétien' ? 'Lieu de culte' : nature),
    categorie,
    nature: detail || nature,
    position: [Number(position[0].toFixed(6)), Number(position[1].toFixed(6))],
    ...ici,
    ...(categorie !== 'eau' && importance <= (categorie === 'patrimoine' ? 2 : 3) ? { remarquable: true } : {}),
    ...(majLe ? { majLe } : {}),
    ...(precision > 0 && precision < 1000 ? { precision } : {}),
  };
}

export async function lieuxLeLong(ligne: Position[]): Promise<Lieu[]> {
  const proche = creerProche(ligne, MARGE_MAX);
  const demandes = emprises(ligne, MARGE_MAX).flatMap((e) => COUCHES.map((c) => [e, ...c] as const));
  const lots = await parLots(demandes, ([e, couche, filtre]) => lireCouche(couche, e, filtre));
  const gardes = new Map<string, Lieu>();
  for (const entite of lots.flat()) {
    const lieu = versLieu(entite, proche);
    if (!lieu) continue;
    // Un glacier ou un lac est souvent découpé en plusieurs morceaux du même nom.
    const cle = texte(entite.properties.toponyme) ? `${lieu.nature}/${lieu.nom}` : lieu.id;
    const deja = gardes.get(cle);
    if (!deja || lieu.ecart < deja.ecart) gardes.set(cle, lieu);
  }
  // Seule l'eau compte deux fois : une chapelle vue à l'aller est déjà vue.
  return avecPassages(ligne, [...gardes.values()], { concerne: (l) => l.categorie === 'eau' });
}
