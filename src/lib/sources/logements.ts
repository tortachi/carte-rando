// Gîtes d'étape, auberges, refuges gardés et campings de la BD TOPO : ce que refuges.info n'a pas, surtout dans les villages.
import type { PoiSurTrace, Position } from '../../types';
import { estCamping, estGarde } from '../etapes';
import { distance } from '../geo';
import { creerProche, emprises, jourDe, lireCouche, parLots, sommets, type Entite } from './bdtopo';
import { avecPassages, estRetour, nomLieu } from '../passages';
import { fichesLeLong } from './refuges';

/** Un village est souvent un peu à l'écart du sentier. */
const MARGE = 1000;
/** Les refuges non gardés de l'IGN sont laissés de côté : leur état n'est pas connu. */
const FILTRE = "(nature='Camping' OR nature_detaillee IN ('Gîte d''étape','Auberge de jeunesse','Refuge gardé'))";
const PREFIXE = 'ign-';

/** Un refuge passé deux fois est nommé deux fois : on choisit à quel passage on y dort. */
export const passagesPois = (ligne: Position[], pois: PoiSurTrace[]): PoiSurTrace[] => [
  ...avecPassages(ligne, pois.filter((p) => p.type === 'refuge'), { nommer: true }),
  ...avecPassages(ligne, pois.filter((p) => p.type !== 'refuge')),
].sort((a, b) => a.d - b.d);

export const vientDeLIgn = (p: Pick<PoiSurTrace, 'id'>): boolean => p.id.startsWith(PREFIXE);

const texte = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export function versLogement({ properties: p, geometry }: Entite, proche: ReturnType<typeof creerProche>): PoiSurTrace | null {
  const detail = texte(p.nature_detaillee);
  const camping = p.nature === 'Camping';
  const etat = texte(p.etat_de_l_objet);
  // Un parc résidentiel de loisirs n'accueille pas une tente pour une nuit.
  if (!geometry || (etat && etat !== 'En service') || (camping && detail)) return null;
  let position: Position | null = null;
  let ici = { d: 0, ecart: Infinity };
  for (const s of sommets(geometry.coordinates)) {
    const r = proche(s);
    if (r && r.ecart < ici.ecart) [position, ici] = [s, r];
  }
  if (!position || ici.ecart > MARGE) return null;
  const type = camping ? 'camping' : detail.toLowerCase();
  const court = camping ? 'Camping' : detail === "Gîte d'étape" ? 'Gîte' : detail;
  const nom = texte(p.toponyme);
  const majLe = jourDe(p.date_modification) ?? jourDe(p.date_creation);
  return {
    id: PREFIXE + texte(p.cleabs),
    nom: !nom ? `${camping ? 'Camping' : detail} sans nom` : /camping|g[iî]te|auberge|refuge|chalet/i.test(nom) ? nom : `${court} ${nom}`,
    type: 'refuge',
    detail: [type, ici.ecart > 100 && `à ${Math.round(ici.ecart / 10) * 10} m du parcours`, 'ouverture à vérifier'].filter(Boolean).join(' · '),
    position: [Number(position[0].toFixed(6)), Number(position[1].toFixed(6))],
    ...ici,
    fiche: { equipements: [], telephones: [], ...(majLe ? { majLe } : {}) },
  };
}

/** « Refuge du Col de la Vanoise » et « refuge col de la Vanoise » → le même texte. */
const cleNom = (nom: string): string =>
  nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').replace(/\b(refuge|gite|chalet|auberge|etape|sejour|et|de|du|des|d|la|le|les|l)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** Même hébergement que celui d'une fiche refuges.info, ouvert ou non. */
function memeLieu(l: PoiSurTrace, f: { poi: PoiSurTrace; hors: boolean }): boolean {
  if (estCamping(l) || f.poi.type !== 'refuge') return false;
  const m = distance(l.position, f.poi.position);
  const nom = cleNom(l.nom);
  if (m < 1000 && nom !== '' && nom === cleNom(f.poi.nom)) return true;
  return f.hors ? m < 60 : m < 200 && estGarde(f.poi);
}

export async function logementsLeLong(ligne: Position[]): Promise<PoiSurTrace[]> {
  const proche = creerProche(ligne, MARGE);
  const lots = await parLots(emprises(ligne, MARGE, 20_000), (e) => lireCouche('zone_d_activite_ou_d_interet', e, FILTRE));
  const gardes = new Map<string, PoiSurTrace>();
  for (const entite of lots.flat()) {
    const l = versLogement(entite, proche);
    if (l) gardes.set(l.id, l);
  }
  return [...gardes.values()];
}

/**
 * Refuges et eau de refuges.info, complétés par l'IGN. Si l'IGN ne répond pas, ses `anciens` hébergements sont gardés :
 * une nuit déjà choisie ne doit pas disparaître pour une panne.
 */
export async function hebergementsLeLong(ligne: Position[], anciens: PoiSurTrace[] = []): Promise<{ pois: PoiSurTrace[]; ignLu: boolean }> {
  const [fiches, ign] = await Promise.allSettled([fichesLeLong(ligne, MARGE), logementsLeLong(ligne)]);
  if (fiches.status === 'rejected') throw fiches.reason;
  const ouverts = fiches.value.filter((f) => !f.hors && f.poi.ecart <= 500).map((f) => f.poi);
  const enPlus = (ign.status === 'fulfilled' ? ign.value : anciens.filter((p) => vientDeLIgn(p) && !estRetour(p)).map((p) => ({ ...p, nom: nomLieu(p.nom) })))
    // Une fiche ouverte entre 500 m et 1 km n'est pas montrée : elle ne doit donc pas masquer l'IGN.
    .filter((l) => !fiches.value.some((f) => (f.hors || f.poi.ecart <= 500) && memeLieu(l, f)));
  return { pois: passagesPois(ligne, [...ouverts, ...enPlus]), ignLu: ign.status === 'fulfilled' };
}
