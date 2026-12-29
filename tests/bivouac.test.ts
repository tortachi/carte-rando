import { afterEach, describe, expect, it, vi } from 'vitest';
import { avisBivouac, creerBivouac, emplacements, garderBivouacs, proposerTente } from '../src/lib/bivouac';
import { estCamping, estGarde } from '../src/lib/etapes';
import { longueur } from '../src/lib/geo';
import { ecrirePartage, lirePartage } from '../src/lib/partage';
import { deDuree } from '../src/lib/recherche';
import { dureeDuNom } from '../src/lib/sources/ign';
import { garesLeLong, trierArrets } from '../src/lib/sources/transports';
import { REGLAGES_PAR_DEFAUT, type PoiSurTrace, type Position, type Randonnee, type Sortie, type Zone } from '../src/types';

afterEach(() => vi.unstubAllGlobals());
// 40 km environ, plein sud.
const vers = (lon: number, lat: number): Position[] => Array.from({ length: 41 }, (_, i) => [lon, lat - i * 0.009]);
const ligne = vers(6.3, 44.9);
const total = longueur(ligne);
const zone = (id: string, de: number, a: number, type: Zone['type'] = 'reserve'): Zone => ({ id, nom: 'X', type, passages: [{ de, a, entree: [6.3, 44.9] }] });
const route = (d: number): Sortie => ({ id: `s${d}`, d, route: 'D1', metres: 0, plus: 0, moins: 0, trace: [[6.3, 44.9]] });
const rando = (c: Partial<Randonnee> = {}): Randonnee => ({ id: 'a', nom: 'a', creeLe: 0, ligne, profil: [], pois: [], nuits: [], manques: [], zones: [], sorties: [], ...c });
const r = { ...REGLAGES_PAR_DEFAUT, tente: true };
const lieu = (id: string, d: number, detail: string): PoiSurTrace => ({ id, nom: id, type: 'refuge', detail, position: [6.3, 44.9], d, ecart: 0 });

describe('règles de bivouac', () => {
  const etat = (x: Partial<Randonnee>, d = 20_000) => avisBivouac(rando(x), d, r).etat;
  it('suit les textes connus et ne devine pas les autres', () => {
    expect(etat({})).toBe('libre');
    expect(etat({ zones: [zone('FR3600074', 0, 40_000)] })).toBe('permis');
    expect(avisBivouac(rando({ zones: [zone('FR3600112', 0, 40_000)] }), 20_000, r)).toMatchObject({ etat: 'interdit', texte: expect.stringContaining('belle étoile') });
    expect(etat({ zones: [zone('FR3600136', 0, 40_000)] })).toBe('verifier');
    expect(etat({ zones: [zone('FR3300004', 0, 40_000, 'parc')] })).toBe('verifier');
    expect(etat({ zones: [zone('FR3500001', 0, 40_000, 'integrale')] })).toBe('interdit');
    expect(avisBivouac({ ...rando(), zones: undefined } as unknown as Randonnee, 20_000, r).etat).toBe('verifier');
  });
  it('garde la plus sévère, et ne parle que de la zone où l’on est', () => {
    expect(etat({ zones: [zone('FR3600074', 0, 40_000), zone('FR3300001', 0, 40_000, 'parc')] })).toBe('interdit');
    expect(etat({ zones: [zone('FR3300001', 0, 10_000, 'parc')] })).toBe('libre');
  });
  it('demande une heure de marche jusqu’à la limite et jusqu’à la route', () => {
    const parc = [zone('FR3300005', 10_000, 30_000, 'parc')];
    expect(etat({ zones: parc })).toBe('permis');
    expect(etat({ zones: parc }, 12_000)).toBe('interdit'); // 2 km de la limite, à 3 km/h
    expect(etat({ zones: parc, sorties: [route(21_000)] })).toBe('interdit');
    expect(etat({ zones: parc, sorties: [route(24_000)] })).toBe('permis');
  });
  it('connaît Belle-Île et l’Écosse, pas l’Angleterre', () => {
    expect(avisBivouac(rando({ ligne: vers(-3.2, 47.4) }), 2000, r).etat).toBe('interdit');
    expect(avisBivouac(rando({ ligne: vers(-6.2, 57.6) }), 2000, r).etat).toBe('permis');
    expect(avisBivouac(rando({ ligne: vers(-3, 54.6) }), 2000, r).etat).toBe('verifier');
  });
});

describe('nuits sous la tente', () => {
  it('évite les interdictions et les villages, et préfère l’eau', () => {
    const x = rando({
      zones: [zone('FR3300001', 0, 12_000, 'parc')],
      commerces: [{ id: 'osm-node-1', nom: 'É', type: 'courses', nature: 'épicerie', position: [6.3, 44.7], d: 20_000, ecart: 0 }],
      pois: [{ ...lieu('e', 17_400, 'source'), type: 'eau' }],
    });
    const l = emplacements(x, r, null).map((p) => p.d);
    expect(l.every((d) => d > 12_000 && Math.abs(d - 20_000) >= 500)).toBe(true);
    const p = proposerTente(x, r, null);
    expect(p.pois.find((q) => q.id === p.nuits[0])!.detail).toMatch(/eau .*(après|avant|sur place)/);
    expect(p.depasse).toBe(false);
    expect(p.pois.filter((q) => q.id.startsWith('biv-')).map((q) => q.id)).toEqual(p.nuits);
  });
  it('prend le camping plutôt qu’un bivouac, et le refuge en dernier recours', () => {
    expect(proposerTente(rando({ pois: [lieu('c', 17_000, 'camping'), lieu('g', 18_000, 'refuge gardé')] }), { ...r, heuresParJour: 8 }, null).nuits).toEqual(['c']);
    const interdit = [zone('FR3300001', 0, 40_000, 'parc')];
    expect(proposerTente(rando({ zones: interdit, pois: [lieu('g', 18_000, 'refuge gardé')] }), { ...r, heuresParJour: 8 }, null).nuits).toEqual(['g']);
  });
  it('un bivouac n’est ni un abri ni un lieu à réserver, et s’efface quand on n’y dort plus', () => {
    const b = creerBivouac(rando(), 9000);
    expect([estCamping(b), estGarde(b)]).toEqual([true, false]);
    expect(b.detail).toContain('pas d’eau connue');
    expect(garderBivouacs([b], [], [])).toEqual([]);
    expect(garderBivouacs([], [b], [b.id])).toEqual([b]);
    expect(b.d < total).toBe(true);
  });
});

describe('gares et cars', () => {
  const gare = (id: string, nature: string, lon: number, lat: number) => ({ properties: { cleabs: id, nature, toponyme: id, date_modification: '2025-06-26T13:09:32Z' }, geometry: { type: 'MultiPolygon', coordinates: [[[[lon, lat], [lon, lat]]]] } });
  it('garde les plus proches des deux bouts, avec la marche quand elle est possible', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (!url.includes('itineraire')) return { ok: true, json: async () => ({ features: [gare('Haut', 'Arrêt voyageurs', 6.33, 44.9), gare('Bas', 'Gare voyageurs et fret', 6.3, 44.52), gare('Milieu', 'Gare routière', 6.31, 44.7)] }) };
      const q = new URL(url).searchParams;
      const [de, a] = ['start', 'end'].map((k) => q.get(k)!.split(',').map(Number)) as [Position, Position];
      // Vers « Bas », une ligne droite de 3 km : c'est un bateau.
      return { ok: true, json: async () => ({ distance: 4000, geometry: { coordinates: a[1] === 44.52 ? [de, a] : Array.from({ length: 11 }, (_, i) => [de[0] + ((a[0] - de[0]) * i) / 10, de[1] + ((a[1] - de[1]) * i) / 10]) } }) };
    }));
    const g = await garesLeLong(ligne);
    expect(g.map((x) => x.nom)).toEqual(['Haut', 'Milieu', 'Bas']);
    expect(g[0]!.depart).toMatchObject({ pied: 4000 });
    expect(g[2]!.arrivee!.pied).toBeUndefined();
    const lue = lirePartage(ecrirePartage(rando({ gares: g })));
    expect(lue.gares).toEqual(g);
  });
  it('ne compte qu’une fois un arrêt des deux côtés de la route', () => {
    const n = (id: number, lon: number, name: string) => ({ type: 'node', id, lat: 44.8, lon, tags: { highway: 'bus_stop', name } });
    expect(trierArrets([n(1, 6.3, 'Mairie'), n(2, 6.3003, 'Mairie'), n(3, 6.301, 'École'), n(4, 6.309, 'Loin')], ligne).map((a) => a.nom).sort()).toEqual(['Mairie', 'École'].sort());
  });
});

it('trie les randos par durée sans cacher celles qu’on ne connaît pas', () => {
  expect([dureeDuNom('Vacances dans les bois - 3.4 km'), dureeDuNom('Grande Traversée du Vercors'), dureeDuNom('Circuit du Tour'), dureeDuNom('Via Vercors')]).toEqual([{ duree: 'courte' }, { duree: 'longue' }, { duree: 'courte' }, {}]);
  const l = [{ duree: 'longue' }, { duree: 'courte' }, {}].map((x, i) => ({ id: String(i), nom: '', detail: '', source: 'ign' as const, ...x })) as Parameters<typeof deDuree>[0];
  expect([deDuree(l, 'longue'), deDuree(l, 'courte'), deDuree(l, 'toutes')].map((x) => x.map((y) => y.id).join(''))).toEqual(['02', '12', '012']);
});
