// Présentation des lieux et des échappatoires, commune aux listes, à la carte et à la vue 3D.
import { distance } from './geo';
import type { CategorieLieu, Lieu, PointProfil, PoiSurTrace, Reglages, Sortie } from '../types';
import { formaterJour } from './dates';
import { tempsRetour } from './secours';
import { freinage, tempsRestant } from './temps';

export const CATEGORIES: Record<CategorieLieu, { titre: string; signe: string }> = {
  vue: { titre: 'Points de vue', signe: '🔭' },
  nature: { titre: 'Nature à voir', signe: '🏞️' },
  patrimoine: { titre: 'Patrimoine', signe: '⛪' },
  passage: { titre: 'Cols et sommets', signe: '⛰️' },
  eau: { titre: 'Points d’eau', signe: '💧' },
};

const fiche = (majLe: string | undefined): string | false => majLe !== undefined && `fiche modifiée le ${formaterJour(majLe)} ${majLe.slice(0, 4)}`;

/** « IGN, modifié le mer. 30 déc. 2026, à 30 m près » : d'où vient l'information et ce qu'elle vaut. */
export const provenance = (l: Lieu): string =>
  [l.id.startsWith('osm-') ? 'OpenStreetMap' : 'IGN BD TOPO', fiche(l.majLe), l.precision && `placé à ${l.precision} m près`]
    .filter(Boolean).join(', ');

export interface PointEau {
  nom: string;
  d: number;
  source: string;
  /** À quelle distance du parcours. */
  ecart: number;
  potable?: boolean;
  poi?: PoiSurTrace;
}

/** Signalé à sec sur refuges.info : montré sur la carte, jamais compté comme point d'eau. */
export const tari = (p: Pick<PoiSurTrace, 'type' | 'detail'>): boolean => p.type === 'eau' && / · Tari/i.test(p.detail);

/** Points d'eau des trois sources, sans doublon : refuges.info décrit le débit, OpenStreetMap dit si l'eau se boit, l'IGN est plus complet. */
export function pointsEau(pois: PoiSurTrace[], lieux: Lieu[] = []): PointEau[] {
  const info = pois.filter((p) => p.type === 'eau' && !tari(p)).map((p): PointEau => ({ nom: p.nom, d: p.d, ecart: p.ecart, source: ['refuges.info', fiche(p.fiche?.majLe)].filter(Boolean).join(', '), poi: p }));
  const aSec = pois.filter(tari);
  const lus = lieux.filter((l) => l.categorie === 'eau');
  const dits = lus.filter((l) => l.potable !== undefined);
  const autres = lus
    // Dite mauvaise : ni elle, ni la même chez l'IGN. Dite bonne : l'IGN ferait doublon.
    .filter((l) => l.potable !== false && (l.potable || !dits.some((x) => distance(x.position, l.position) < 60)))
    .filter((l) => !info.some((p) => Math.abs(p.d - l.d) < 60)
      // L'IGN ignore qu'une fontaine est à sec : la même, à moins de 60 m, n'est pas proposée non plus.
      && !aSec.some((p) => distance(p.position, l.position) < 60))
    .map((l): PointEau => ({ nom: l.nom, d: l.d, ecart: l.ecart, source: provenance(l), ...(l.potable ? { potable: true } : {}) }));
  return [...info, ...autres].sort((a, b) => a.d - b.d);
}

export interface Echappatoire {
  sortie: Sortie;
  /** Distance à parcourir sur le tracé avant de le quitter ; négative s'il faut reculer. */
  surTrace: number;
  heures: number;
}

/** Les deux façons les plus rapides de rejoindre une route depuis la position actuelle. */
export function echappatoires(sorties: Sortie[], profil: PointProfil[], d: number, r: Pick<Reglages, 'vitesseKmh' | 'monteeMh'>): Echappatoire[] {
  return sorties
    .map((sortie) => ({
      sortie,
      surTrace: sortie.d - d,
      heures: (sortie.d >= d ? tempsRestant(profil, d, sortie.d, r) : tempsRetour(profil, d, sortie.d, r)).heures
        + sortie.metres / 1000 / r.vitesseKmh + sortie.plus / r.monteeMh + freinage(sortie.metres, sortie.moins, r),
    }))
    .sort((a, b) => a.heures - b.heures)
    .slice(0, 2);
}

export const nomRoute = (s: Sortie): string => (s.route === 'route' ? 'une route' : `la route « ${s.route} »`);
