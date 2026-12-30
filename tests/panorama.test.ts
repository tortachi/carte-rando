// Panorama : direction, crêtes par plan, sommets visibles ou cachés, noms qui ne se chevauchent pas.
import { describe, expect, it, vi, afterEach } from 'vitest';
import { azimutVers, calculerPanorama, choisirNoms, PAS, type SommetVu } from '../src/lib/panorama';
import { compacter, Relief, tuilesRelief } from '../src/lib/relief';
import { sommetsAutour, trier } from '../src/lib/sources/sommets';
import type { Position, Sommet } from '../src/types';

const LAT = 45.38;
const ICI: Position = [6.9, LAT];
const ligne: Position[] = [ICI, [6.92, LAT]];
/** Terrain décrit en mètres à l'est et au nord du point de vue. */
function terrain(altitude: (est: number, nord: number) => number): Relief {
  const parLon = 111_320 * Math.cos((LAT * Math.PI) / 180);
  return new Relief(new Map(tuilesRelief(ligne).map((k) => {
    const [z, x, y] = k.split('/').map(Number) as [number, number, number];
    const t = 180 / 2 ** z;
    return [k, compacter(Float32Array.from({ length: 256 * 256 }, (_, n) =>
      altitude(((x + ((n % 256) + 0.5) / 256) * t - 180 - ICI[0]) * parLon, (90 - (y + (Math.floor(n / 256) + 0.5) / 256) * t - LAT) * 111_320)))];
  })));
}
const a = (est: number, nord: number): Position => [ICI[0] + est / (111_320 * Math.cos((LAT * Math.PI) / 180)), LAT + nord / 111_320];
const sommet = (nom: string, position: Position, alt: number, rang = 5): Sommet => ({ nom, position, alt, rang });
afterEach(() => vi.unstubAllGlobals());

describe('panorama', () => {
  it('donne la direction', () => {
    expect([a(0, 1000), a(1000, 0), a(0, -1000), a(-1000, 0)].map((p) => Math.round(azimutVers(ICI, p)) % 360)).toEqual([0, 90, 180, 270]);
  });
  it('dessine une crête du bon côté et dans le bon plan, et cache ce qui est derrière', async () => {
    // Mur de 2000 m à 8 km à l'est ; ailleurs, une plaine à 1000 m.
    const relief = terrain((est) => (est > 7800 && est < 8400 ? 2000 : 1000));
    const vue = (await calculerPanorama(relief, ICI, [
      sommet('Derrière', a(15_000, 0), 2200), sommet('Bien plus haut', a(15_000, 0), 3500), sommet('Au sud', a(0, -5000), 1300),
      sommet('Sous les pieds', a(50, 0), 1000), sommet('Trop loin', a(0, 25_000), 4000),
    ]))!;
    const est = 90 / PAS;
    expect(vue.cretes[3]![est]).toBeCloseTo(7, 0);
    expect(vue.cretes[1]![est]).toBeLessThan(0.1);
    expect(vue.cretes[3]![270 / PAS]).toBeLessThan(0.1);
    expect(vue.sommets.map((s) => s.nom)).toEqual(['Bien plus haut', 'Au sud']);
    expect(vue.sommets[1]!.metres).toBeCloseTo(5000, -2);
  });
  it('se tait sans relief', async () => {
    expect(await calculerPanorama(new Relief(new Map()), ICI, [])).toBeNull();
  });
  it('garde les noms importants, sans chevauchement, même de part et d’autre du nord', () => {
    const vu = (nom: string, azimut: number, rang: number, hauteur = 5): SommetVu => ({ ...sommet(nom, ICI, 0, rang), azimut, hauteur, metres: 1000 });
    expect(choisirNoms([vu('petit', 359.5, 6, 9), vu('grand', 0.5, 2), vu('bas', 90, 5, 1), vu('haut', 91, 5, 8)], 2).map((s) => s.nom)).toEqual(['grand', 'haut']);
  });
  it('lit les sommets nommés de l’IGN une seule fois, avec leur altitude', async () => {
    const entite = (toponyme: unknown, p: Position, importance = '5') => ({ properties: { toponyme, importance }, geometry: { type: 'Point', coordinates: p } });
    const features = [entite('La Pointe', a(0, 3000)), entite('La Pointe', a(5, 3000)), entite('', a(0, 1000)), entite('Loin', a(0, 30_000)), entite('Le Grand', a(0, 9000), '2'), entite('En Italie', a(12_000, 0))];
    expect(trier(features, ligne).map((s) => s.nom)).toEqual(['Le Grand', 'La Pointe', 'En Italie']);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('altimetrie') ? { elevations: [3012.4, 2100.6, -99999] } : { features }))));
    expect(await sommetsAutour(ligne)).toEqual([expect.objectContaining({ nom: 'Le Grand', alt: 3012 }), expect.objectContaining({ nom: 'La Pointe', alt: 2101 })]);
  });
});
