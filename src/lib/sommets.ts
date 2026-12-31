// Sommets et cols atteints : ceux près desquels passe une trace marchée.
import type { Position, Randonnee } from '../types';
import { distance } from './geo';

const PRES_M = 80;
export interface Atteint { nom: string; date: number }
export function atteints(rando: Pick<Randonnee, 'sommets' | 'lieux'>, points: { date: number; position: Position }[]): Atteint[] {
  const buts = [
    ...(rando.sommets ?? []).map((s) => ({ nom: s.nom, position: s.position })),
    ...(rando.lieux ?? []).filter((l) => /^(col|sommet|pic|crête)/i.test(l.nature)).map((l) => ({ nom: l.nom, position: l.position })),
  ];
  const vus = new Map<string, number>();
  for (const b of buts) {
    if (vus.has(b.nom)) continue;
    // Un degré de latitude fait 111 km : écarter vite ce qui est loin.
    const p = points.find((x) => Math.abs(x.position[1] - b.position[1]) < 0.001 && distance(x.position, b.position) <= PRES_M);
    if (p) vus.set(b.nom, p.date);
  }
  return [...vus].map(([nom, date]) => ({ nom, date })).sort((a, b) => a.date - b.date);
}
