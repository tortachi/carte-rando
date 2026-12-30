// Hébergements, eau et lieux à voir d'OpenStreetMap, là où ni l'IGN ni refuges.info ne vont.
import type { CategorieLieu, Lieu, PoiSurTrace, Position } from '../../types';
import { avecPassages } from '../passages';
import { creerProche } from './bdtopo';
import { ficheLe, idOsm, lieuDe, telephoneDe, type Element } from './overpass';

const MARGE_NUIT = 1000;
const MARGE_LIEU = 500;

const NUITS: Record<string, string> = { alpine_hut: 'refuge gardé', wilderness_hut: 'cabane', hostel: 'auberge', guest_house: 'gîte ou chambre d’hôtes', hotel: 'hôtel', camp_site: 'camping' };
const HISTOIRE = ['castle', 'fort', 'monument', 'archaeological_site', 'ruins'];
const NOMS_LIEUX: Record<string, string> = {
  viewpoint: 'point de vue', waterfall: 'cascade', cave_entrance: 'grotte', peak: 'sommet', saddle: 'col', lighthouse: 'phare',
  castle: 'château', fort: 'fort', monument: 'monument', archaeological_site: 'site archéologique', ruins: 'ruines', drinking_water: 'eau potable', spring: 'source',
};

export const criteresEtranger = (cadre: string): string[] => [
  `nwr[tourism~"^(${Object.keys(NUITS).join('|')}|viewpoint)$"](${cadre});`,
  `nwr[amenity=shelter][shelter_type~"^(basic_hut|lean_to)$"](${cadre});`,
  `nwr[amenity=drinking_water](${cadre});`,
  `nwr[natural~"^(spring|peak|saddle|cave_entrance)$"](${cadre});`,
  `nwr[waterway=waterfall](${cadre});`,
  `nwr[historic~"^(${HISTOIRE.join('|')})$"][name](${cadre});`,
  `nwr[man_made=lighthouse](${cadre});`,
];

const ferme = (t: Record<string, string>) => /^(closed|off)$/i.test(t.opening_hours ?? '') || /^(private|no)$/.test(t.access ?? '');
const majuscule = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function versNuit(e: Element, proche: ReturnType<typeof creerProche>): PoiSurTrace | null {
  const t = e.tags ?? {};
  const type = NUITS[t.tourism ?? ''] ?? (t.amenity === 'shelter' ? 'abri' : undefined);
  const position = lieuDe(e);
  if (!type || !position || ferme(t) || (type === 'camping' && t.tents === 'no')) return null;
  const ici = proche(position);
  if (!ici || ici.ecart > MARGE_NUIT) return null;
  const tel = telephoneDe(t);
  const site = t.website ?? t['contact:website'];
  const majLe = ficheLe(e);
  return {
    id: idOsm(e), nom: t.name?.trim() || `${majuscule(type)} sans nom`, type: 'refuge', position, ...ici,
    detail: [type, ici.ecart > 100 && `à ${Math.round(ici.ecart / 10) * 10} m du parcours`, 'ouverture à vérifier'].filter(Boolean).join(' · '),
    fiche: { equipements: [], telephones: tel ? [tel] : [], ...(site ? { contact: site } : {}), ...(majLe ? { majLe } : {}) },
  };
}

export function versLieu(e: Element, proche: ReturnType<typeof creerProche>): Lieu | null {
  const t = e.tags ?? {};
  const position = lieuDe(e);
  const [categorie, nature]: [CategorieLieu, string] | [] =
    t.tourism === 'viewpoint' ? ['vue', 'viewpoint']
      : t.amenity === 'drinking_water' ? ['eau', 'drinking_water']
        : t.natural === 'spring' ? ['eau', 'spring']
          : t.natural === 'peak' || t.natural === 'saddle' ? ['passage', t.natural]
            : t.natural === 'cave_entrance' ? ['nature', 'cave_entrance']
              : t.waterway === 'waterfall' ? ['nature', 'waterfall']
                : t.man_made === 'lighthouse' ? ['patrimoine', 'lighthouse']
                  : HISTOIRE.includes(t.historic ?? '') ? ['patrimoine', t.historic!] : [];
  if (!categorie || !nature || !position) return null;
  // « drinking_water=no » : une source que quelqu'un a jugée impropre.
  if (categorie === 'eau' && (t.drinking_water === 'no' || ferme(t))) return null;
  const nom = t['name:fr']?.trim() || t.name?.trim();
  if (!nom && categorie !== 'vue' && categorie !== 'eau') return null;
  const ici = proche(position);
  if (!ici || ici.ecart > MARGE_LIEU) return null;
  const majLe = ficheLe(e);
  return { id: idOsm(e), nom: nom ?? majuscule(NOMS_LIEUX[nature]!), categorie, nature: NOMS_LIEUX[nature]!, position, ...ici, ...(nature === 'drinking_water' || (categorie === 'eau' && t.drinking_water === 'yes') ? { potable: true } : {}), ...(majLe ? { majLe } : {}) };
}

export function trierEtranger(elements: Element[], ligne: Position[]): { pois: PoiSurTrace[]; lieux: Lieu[] } {
  const proche = creerProche(ligne, MARGE_NUIT);
  const pois = new Map<string, PoiSurTrace>();
  const lieux = new Map<string, Lieu>();
  for (const e of elements) {
    const p = versNuit(e, proche);
    const l = p ? null : versLieu(e, proche);
    if (p) pois.set(p.id, p);
    if (l) lieux.set(l.id, l);
  }
  return { pois: avecPassages(ligne, [...pois.values()], { nommer: true }), lieux: avecPassages(ligne, [...lieux.values()], { concerne: (l) => l.categorie === 'eau' }) };
}
