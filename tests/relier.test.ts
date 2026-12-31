import { describe, expect, it } from 'vitest';
import { journees, resumer } from '../src/lib/carnet';
import type { PointJournal } from '../src/lib/db';
import { cumul, positionA } from '../src/lib/geo';
import { relier } from '../src/lib/relier';
import type { Position } from '../src/types';

// Un détour en équerre : la ligne droite entre les bouts serait plus courte.
const ligne: Position[] = [[6, 45], [6.05, 45], [6.05, 45.04]];
const total = cumul(ligne).at(-1)!;
const point = (d: number, jour: number, h: number): PointJournal => ({ rando: 'r', date: new Date(2026, 6, jour, h).getTime(), position: positionA(ligne, d), precision: 8, d });
const profil = [{ d: 0, alt: 1000 }, { d: total, alt: 1500 }];

describe('positions espacées', () => {
  it('trois positions suffisent aux chiffres du jour, pauses comprises', () => {
    const [j, ...autres] = journees(relier([point(0, 1, 8), point(3000, 1, 10), point(total, 1, 12)], ligne), profil);
    expect(autres).toEqual([]);
    expect(j!.metres / total).toBeCloseTo(1, 1);
    expect([j!.heures, j!.pauses]).toEqual([4, true]);
    expect(j!.plus).toBeGreaterThan(450);
    expect(resumer(j!)).toContain('pauses comprises');
  });
  it('un trajet trop rapide pour être marché reste un trou', () => {
    expect(relier([point(0, 1, 8), point(total, 1, 8.2)], ligne)).toHaveLength(2);
    expect(relier([{ ...point(0, 1, 8) }, { ...point(total, 1, 8), date: point(0, 1, 8).date + 600_000 }], ligne).some((p) => p.deduit)).toBe(false);
  });
  it('la fin d’étape oubliée le soir compte pour la veille, sans la nuit', () => {
    const jours = journees(relier([point(0, 1, 8), point(3000, 1, 10), point(6000, 2, 8), point(total, 2, 9)], ligne), profil);
    expect(jours).toHaveLength(2);
    expect(jours[0]!.heures).toBeCloseTo(3, 0);
    expect(jours[1]!.metres).toBeLessThan(total - 5500);
  });
  it('un demi-tour se relie dans l’autre sens', () => {
    const r = relier([point(3000, 1, 8), point(1000, 1, 9)], ligne);
    expect(r.every((p, i) => !i || (p.d! < r[i - 1]!.d! && p.date >= r[i - 1]!.date))).toBe(true);
  });
});
