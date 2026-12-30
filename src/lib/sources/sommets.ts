// Sommets nommés de la BD TOPO (IGN) visibles peut-être depuis le parcours, avec leur altitude : pour le panorama.
import type { Position, Sommet } from '../../types';
import { altitudesIgn } from '../elevation';
import { distance, echantillonner } from '../geo';
import { PORTEE_M } from '../panorama';
import { loinDeFrance } from '../territoires';
import { emprises, lireCouche, parLots, sommets as points, type Entite } from './bdtopo';

/** Au-delà, les moins importants selon l'IGN sont laissés : chaque altitude est demandée au réseau. */
const MAX_SOMMETS = 2000;

/** Les sommets nommés, une fois chacun, à portée de vue du parcours. */
export function trier(entites: Entite[], ligne: Position[]): Omit<Sommet, 'alt'>[] {
  const reperes = echantillonner(ligne, 2000);
  const vus = new Map<string, Omit<Sommet, 'alt'>>();
  for (const { properties: p, geometry } of entites) {
    const nom = typeof p.toponyme === 'string' ? p.toponyme.trim() : '';
    const lieu = geometry && points(geometry.coordinates)[0];
    if (!nom || !lieu || !reperes.some((r) => distance(r, lieu) <= PORTEE_M)) continue;
    const position: Position = [Number(lieu[0].toFixed(5)), Number(lieu[1].toFixed(5))];
    vus.set(`${nom}/${position.map((v) => v.toFixed(2)).join('/')}`, { nom, position, rang: Number(p.importance) || 9 });
  }
  return [...vus.values()].sort((a, b) => a.rang - b.rang).slice(0, MAX_SOMMETS);
}

export async function sommetsAutour(ligne: Position[]): Promise<Sommet[]> {
  if (loinDeFrance(ligne)) return [];
  const lots = await parLots(emprises(ligne, PORTEE_M, 30_000), (e) =>
    lireCouche('detail_orographique', e, "nature IN ('Sommet','Pic') AND toponyme IS NOT NULL"));
  const nommes = trier(lots.flat(), ligne);
  const paquets = Array.from({ length: Math.ceil(nommes.length / 100) }, (_, i) => nommes.slice(i * 100, i * 100 + 100));
  const altitudes = (await parLots(paquets, (x) => altitudesIgn(x.map((s) => s.position)))).flat();
  return nommes.flatMap((s, i) => (altitudes[i] == null ? [] : [{ ...s, alt: Math.round(altitudes[i]!) }]));
}
