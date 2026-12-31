// GPX d'une rando ou d'une seule étape, pour une montre ou une autre appli : altitudes et lieux utiles compris.
import type { Randonnee } from '../types';
import { nomDelicat } from './difficulte';
import { cumul, extraire, longueur } from './geo';
import { ecrireGpx, type PointGpx } from './gpx';
import { versGpx } from './reperes';
import { altitudeA, sansRelief } from './temps';

/** Un point d'eau plus loin du parcours encombrerait la montre. */
const EAU_M = 300;

/** Refuges, eau et passages délicats entre deux distances, dans l'ordre de marche. */
export function lieuxUtiles(rando: Randonnee, de: number, a: number): PointGpx[] {
  const ici = (d: number) => d >= de - 1 && d <= a + 1;
  return [
    ...rando.pois.filter((p) => ici(p.d) && (p.type === 'refuge' || p.ecart <= EAU_M))
      .map((p) => ({ d: p.d, position: p.position, nom: p.nom, ...(p.type === 'refuge' ? { type: 'Hébergement', signe: 'Lodge' } : { type: 'Eau', signe: 'Drinking Water' }) })),
    ...(rando.lieux ?? []).filter((l) => l.categorie === 'eau' && ici(l.d) && l.ecart <= EAU_M)
      .map((l) => ({ d: l.d, position: l.position, nom: l.nom, type: 'Eau', signe: 'Drinking Water' })),
    ...(rando.difficulte?.passages ?? []).filter((p) => ici(p.de))
      .map((p) => ({ d: p.de, position: p.position, nom: nomDelicat(p), type: 'Passage délicat', signe: 'Danger Area' })),
  ].sort((x, y) => x.d - y.d).map(({ d: _, ...p }) => p);
}

export function gpxDe(rando: Randonnee, avecLieux: boolean, etape?: { nom: string; de: number; a: number }): string {
  const total = longueur(rando.ligne);
  const { de, a } = etape ?? { de: 0, a: total };
  const ligne = etape ? extraire(rando.ligne, de, a) : rando.ligne;
  const altitudes = sansRelief(rando.profil) ? undefined : [cumul(ligne).map((d) => altitudeA(rando.profil, de + d))];
  const reperes = etape ? (rando.reperes ?? []).filter((r) => r.d >= de && r.d <= a) : rando.reperes;
  return ecrireGpx(etape?.nom ?? rando.nom, [ligne], undefined, [...versGpx(reperes), ...(avecLieux ? lieuxUtiles(rando, de, a) : [])], altitudes);
}
