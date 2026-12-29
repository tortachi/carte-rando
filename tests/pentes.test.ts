import { describe, expect, it } from 'vitest';
import { chercherPentes, inclinaison, longueurPentes, nomVersant } from '../src/lib/pentes';
import { ecrirePartage } from '../src/lib/partage';
import { compacter, Relief, tuilesRelief } from '../src/lib/relief';
import type { Position } from '../src/types';

const LAT = 45.38;
const ligne: Position[] = [[6.9, LAT], [6.92, LAT]];
/** Terrain décrit en mètres au nord du parcours. */
function terrain(altitude: (nord: number, lon: number) => number): Relief {
  const tuiles = new Map<string, Uint16Array>();
  for (const k of tuilesRelief(ligne)) {
    const [z, x, y] = k.split('/').map(Number) as [number, number, number];
    const t = 180 / 2 ** z;
    tuiles.set(k, compacter(Float32Array.from({ length: 256 * 256 }, (_, n) => altitude((90 - (y + (Math.floor(n / 256) + 0.5) / 256) * t - LAT) * 111_320, (x + ((n % 256) + 0.5) / 256) * t - 180))));
  }
  return new Relief(tuiles);
}
const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);
const types = async (r: Relief) => (await chercherPentes(r, ligne)).passages.map((p) => p.type);

describe('pentes raides', () => {
  it('mesure l’inclinaison et le versant', () => {
    const i = inclinaison(terrain((n) => 1500 + n * tan(35)), [6.91, LAT])!;
    expect(i.degres).toBeCloseTo(35, 0);
    expect(nomVersant(i.versant)).toBe('sud');
    expect([359, 44, 270].map(nomVersant)).toEqual(['nord', 'nord-est', 'ouest']);
  });
  it('distingue terrain raide, pied de pente et terrain sûr', async () => {
    expect(await types(terrain((n) => 1500 + n * tan(35)))).toEqual(['sur']);
    expect(await types(terrain((n) => 1500 + Math.max(0, n - 100) * tan(38)))).toEqual(['dessous']);
    expect(await types(terrain((n) => 1500 + n * tan(20)))).toEqual([]);
  });
  it('ignore une pente trop lointaine, sous le parcours, ou derrière une crête', async () => {
    expect(await types(terrain((n) => 1500 + Math.max(0, n - 450) * tan(35)))).toEqual([]);
    expect(await types(terrain((n) => 1500 + Math.min(0, n + 100) * tan(38)))).toEqual([]);
    // Butte de 40 m, creux, puis grande pente.
    expect(await types(terrain((n) => 1500 + (n < 80 ? Math.max(0, n) * 0.5 : n < 200 ? 40 - (n - 80) * 0.33 : (n - 200) * tan(42))))).toEqual([]);
  });
  it('mesure la longueur et réunit les passages voisins', async () => {
    const p = await chercherPentes(terrain((n, lon) => 1500 + (lon > 6.91 ? n * tan(35) : 0)), ligne);
    expect(longueurPentes(p, 'sur')).toBeGreaterThan(700);
    expect(longueurPentes(p, 'sur')).toBeLessThan(850);
    expect(p.couverture).toBe(1);
  });
  it('dit quand le relief manque, et ne part pas avec le partage', async () => {
    expect(await chercherPentes(new Relief(new Map()), ligne)).toEqual({ passages: [], couverture: 0 });
    const r = { id: 'a', nom: 'a', creeLe: 0, ligne, profil: [], pois: [], nuits: [], manques: [], pentes: { passages: [], couverture: 1 } };
    expect(ecrirePartage(r)).not.toContain('pentes');
  });
});
