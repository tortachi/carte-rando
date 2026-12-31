import { describe, expect, it } from 'vitest';
import { COTES, coterEtape, coterRando, direTerrain } from '../src/lib/cotation';
import type { Etape } from '../src/lib/etapes';
import type { Delicat, Difficulte } from '../src/types';

const etape = (de: number, a: number, plus: number, repos = false): Etape => ({ id: 'x', nom: '', date: '2027-07-01', de, a, detour: 0, repos, prevision: null, temps: { metres: a - de, plus, moins: 0, heures: repos ? 0 : (a - de) / 3000 + plus / 400, reliefConnu: true } });
const terrain = (...passages: Partial<Delicat>[]): Difficulte => ({ metres: [0, 5000, 0, 0, 0, 0], passages: passages.map((p) => ({ type: 'sentier', de: 0, a: 100, position: [6, 45], ...p }) as Delicat) });
const cote = (e: Etape, d?: Difficulte) => COTES[coterEtape(e, d).cote];

describe('difficulté', () => {
  it('suit l’effort : distance et montée', () => {
    expect([cote(etape(0, 8000, 200)), cote(etape(0, 12_000, 0)), cote(etape(0, 12_000, 800)), cote(etape(0, 18_000, 1200))]).toEqual(['Facile', 'Modérée', 'Difficile', 'Très difficile']);
  });
  it('le terrain la relève, sur l’étape concernée seulement', () => {
    const d = terrain({ type: 'echelle', de: 9000, a: 9010 }, { niveau: 4, de: 20_000, a: 20_500 });
    expect(cote(etape(0, 8000, 0), d)).toBe('Facile');
    expect(coterEtape(etape(8000, 12_000, 0), d)).toEqual({ cote: 2, raison: 'Échelle ou barreaux, effort de 4 km à plat' });
    expect(cote(etape(18_000, 21_000, 0), d)).toBe('Très difficile');
    expect(cote(etape(0, 5000, 0), terrain({ type: 'flou' }, { type: 'gue' }))).toBe('Facile');
  });
  it('la rando vaut son jour le plus dur, et additionne les heures', () => {
    const r = coterRando([etape(0, 9000, 0), etape(9000, 9000, 0, true), etape(9000, 24_000, 800)], undefined);
    expect(r).toMatchObject({ jour: 2, cote: 2 });
    expect(r.heures).toBeCloseTo(3 + 5 + 2);
    expect(r.avecPauses).toBeCloseTo(12.5);
  });
  it('ne tait pas ce qu’on ignore du terrain', () => {
    expect(direTerrain(undefined, 10_000)).toMatch(/pas encore lu/);
    expect(direTerrain(terrain(), 10_000)).toMatch(/sur 50 % .* le reste peut être plus dur/);
  });
});
