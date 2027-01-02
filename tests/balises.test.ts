// Itinéraires balisés hors ligne : lecture d'OpenStreetMap, signes, regroupement, garde et libération.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assembler, decrireSigne, direItineraires, lignesDe } from '../src/lib/balises';
import * as db from '../src/lib/db';
import { sansCartes } from '../src/lib/partage';
import { balisesLeLong } from '../src/lib/sources/balises';
import type { Element } from '../src/lib/sources/overpass';
import type { Position, Randonnee } from '../src/types';

const voie = (id: number, ...p: Position[]): Element => ({ type: 'way', id, geometry: p.map(([lon, lat]) => ({ lon, lat })) });
const relation = (id: number, tags: Record<string, string>, ...voies: number[]): Element => ({ type: 'relation', id, tags, members: voies.map((ref) => ({ type: 'way', ref })) });
const a = voie(1, [6, 45], [6.001, 45.0005]);
const b = voie(2, [6.001, 45.0005], [6.002, 45]);
const gr = relation(10, { ref: 'GR 5', name: 'GR\u00a05 Vosges', network: 'nwn', 'osmc:symbol': 'red:white:red_rectangle' }, 1, 2, 99);
const pr = relation(11, { ref: '12', name: 'Tour du Lac', network: 'lwn', 'osmc:symbol': 'yellow:white:yellow_bar' }, 2);

afterEach(() => vi.unstubAllGlobals());

describe('itinéraires balisés', () => {
  it('lit les signes', () => {
    expect(decrireSigne('red:white:red_lower')).toBe('trait blanc et rouge');
    expect(decrireSigne('orange::yellow_upper:red_lower:BS:black')).toBe('trait jaune et rouge');
    expect(decrireSigne('blue:white:blue_triangle')).toBe('triangle bleu');
    expect(decrireSigne('red:red:white_stripe:red_frame')).toBe('trait blanc sur fond rouge');
    expect(decrireSigne('green:white:green_cross')).toBe('croix verte');
    for (const s of ['', undefined, 'red', 'red:white:shell_modern', 'x:y:z_w']) expect(decrireSigne(s)).toBe('');
  });

  it('un tronçon partagé montre le plus important, et nomme les deux', () => {
    const r = assembler([pr, gr, a, b]);
    expect(r.itineraires.map((x) => x.nom)).toEqual(['GR 5 Vosges', '12 · Tour du Lac']);
    expect(r.groupes.map((g) => [g.suivis, lignesDe(g)])).toEqual([[[0], [[[6, 45], [6.001, 45.0005]]]], [[0, 1], [[[6.001, 45.0005], [6.002, 45]]]]]);
    const dit = direItineraires(r.itineraires, [0, 1]);
    expect([dit.nom, dit.detail]).toEqual(['GR 5 Vosges', 'Balisage : rectangle rouge']);
    expect(dit.note).toContain('Aussi : 12 · Tour du Lac (trait jaune).');
  });

  it('le même GR lu dans deux portions reste un seul itinéraire ; un projet ou une fiche vide ne se dessinent pas', () => {
    const r = assembler([gr, a, gr, b, relation(12, { state: 'proposed', name: 'Projet' }, 1), relation(13, {}, 77)]);
    expect(r.itineraires).toHaveLength(1);
    expect(r.groupes).toHaveLength(1);
    expect(lignesDe(r.groupes[0]!)).toHaveLength(2);
    expect(assembler([])).toEqual({ itineraires: [], groupes: [] });
  });

  it('une longue rando se lit par portions ; une seule qui manque, et rien n’est gardé à moitié', async () => {
    const ligne: Position[] = [[6, 45], [6, 45.5]]; // 55 km : 6 rectangles, 3 demandes
    const fetch = vi.fn(async () => Response.json({ elements: [gr, a, b] }));
    vi.stubGlobal('fetch', fetch);
    expect((await balisesLeLong(ligne)).itineraires).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(3);
    let n = 0;
    vi.stubGlobal('fetch', vi.fn(async () => (++n > 1 ? new Response('', { status: 504 }) : Response.json({ elements: [gr, a, b] }))));
    await expect(balisesLeLong(ligne)).rejects.toThrow();
  });

  it('se garde avec la rando, s’efface avec elle, et ne part pas dans un partage', async () => {
    const r: Randonnee = { id: 'b', nom: 'x', creeLe: 0, ligne: [[6, 45], [6.002, 45]], profil: [], pois: [], nuits: [], manques: [], releves: { balises: 1, lieux: 2 } };
    await db.enregistrerRandonnee(r);
    expect(await db.garderBalises('b', assembler([gr, a, b]))).toBe(true);
    expect(lignesDe((await db.lireBalises('b'))!.groupes[0]!)).toHaveLength(2);
    expect(sansCartes(r).releves).toEqual({ lieux: 2 });
    await db.mettreALaCorbeille('b');
    expect(await db.lireBalises('b')).toBeUndefined();
    await db.sortirDeLaCorbeille('b');
    expect((await db.lireRandonnee('b'))!.releves!.balises).toBeUndefined();
    expect(await db.garderBalises('inconnue', assembler([]))).toBe(false);
  });
});
