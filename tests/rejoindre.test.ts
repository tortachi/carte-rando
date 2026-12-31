import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import * as db from '../src/lib/db';
import { cumul, distance } from '../src/lib/geo';
import { rejoindre, resteARejoindre } from '../src/lib/rejoindre';
import { compacter, decompacter } from '../src/lib/reseau';
import type { Troncon } from '../src/lib/sources/boucles';
import { REGLAGES_PAR_DEFAUT, type Position, type Randonnee } from '../src/types';

/** Position à tant de mètres à l'est et au nord. */
const a = (est: number, nord = 0): Position => [Number((6 + est / (111_195 * Math.cos(Math.PI / 4))).toFixed(6)), Number((45 + nord / 111_195).toFixed(6))];
const sentier = (points: Position[], alts = points.map(() => 1000 as number | null), plus: Partial<Troncon> = {}): Troncon => ({ points, altitudes: alts, gene: 1, sentier: true, ...plus });
const ligne = [a(0), a(2000), a(4000), a(6000)];
const profil = [{ d: 0, alt: 1000 }, { d: 6000, alt: 1000 }];
const trace = [sentier([a(0), a(2000)]), sentier([a(2000), a(4000)]), sentier([a(4000), a(6000)])];
// Un chemin au nord, relié au tracé à 2 km par un sentier court, et à 4 km par un plus long.
const nord = [sentier([a(2000), a(2000, 900)]), sentier([a(2000, 900), a(3000, 900)], [1000, 1100]), sentier([a(3000, 900), a(4000, 900), a(4000)], [1100, 1100, 1000])];
const chercher = (t: Troncon[], p: Position, avant = 2000, but = 6000) => rejoindre(t, ligne, profil, p, avant, but, REGLAGES_PAR_DEFAUT);

describe('rejoindre le tracé', () => {
  it('au plus vite d’abord, puis en avançant vers l’étape', () => {
    const [vite, loin] = chercher([...trace, ...nord], a(2600, 920));
    expect(vite!.d).toBeCloseTo(2000, -2);
    expect(vite!.metres / 1500).toBeCloseTo(1, 1);
    expect(vite!.approche).toBeCloseTo(20, 0);
    expect(vite!.ligne[0]).toEqual(a(2600, 920));
    expect(distance(vite!.ligne.at(-1)!, a(2000))).toBeLessThan(5);
    expect(loin!.d).toBeCloseTo(4000, -2);
    expect(loin!.plus).toBeGreaterThan(20);
    expect(loin!.jusquAuBut!).toBeLessThan(vite!.jusquAuBut!);
  });
  it('un seul choix quand le plus rapide est aussi le meilleur', () => {
    expect(chercher([...trace, ...nord], a(3600, 900))).toHaveLength(1);
  });
  it('passe un bout de chemin isolé, plus proche mais sans issue', () => {
    const [r] = chercher([...trace, ...nord, sentier([a(2500, 950), a(2700, 950)])], a(2600, 945));
    expect(r!.d).toBeCloseTo(2000, -2);
  });
  it('ne propose rien loin de tout sentier, ou si aucun n’y mène', () => {
    expect(chercher([...trace, ...nord], a(2600, 2000))).toEqual([]);
    expect(chercher([sentier([a(0, 900), a(500, 900)])], a(200, 900))).toEqual([]);
  });
  it('dit ce qui reste, et quand on n’est plus dessus', () => {
    const l = [a(2600, 900), a(2000, 900), a(2000)];
    expect(resteARejoindre(l, a(2000, 400), 10)).toBeCloseTo(400, -1);
    expect(resteARejoindre(l, a(2300, 500), 10)).toBeNull();
  });
});

describe('sentiers gardés', () => {
  const tous = [...trace, ...nord, sentier([a(0), a(10)], [null, 1200], { sentier: false, gene: 4 })];
  it('reviennent à l’identique, bouts compris', () => {
    expect(decompacter(compacter(tous))).toEqual(tous);
    expect(cumul(decompacter(compacter(tous))[0]!.points).at(-1)).toBeCloseTo(2000, 0);
  });
  it('partent avec leur rando, et ne s’écrivent pas pour une rando retirée', async () => {
    const r: Randonnee = { id: 'r', nom: 'x', creeLe: 0, ligne, profil, pois: [], nuits: [], manques: [], releves: { reseau: 1 } };
    await db.enregistrerRandonnee(r);
    expect(await db.garderSentiers('r', compacter(tous))).toBe(true);
    expect(decompacter((await db.lireSentiers('r'))!)).toHaveLength(tous.length);
    await db.mettreALaCorbeille('r');
    expect(await db.lireSentiers('r')).toBeUndefined();
    expect(await db.garderSentiers('r', compacter(tous))).toBe(false);
    await db.sortirDeLaCorbeille('r');
    expect((await db.lireRandonnee('r'))!.releves!.reseau).toBeUndefined();
  });
});
