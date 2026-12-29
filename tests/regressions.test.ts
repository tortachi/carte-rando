import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as db from '../src/lib/db';
import { cumul, longueur, situer } from '../src/lib/geo';
import { lireGpx } from '../src/lib/gpx';
import { creerPool } from '../src/lib/tiles';
import type { Position, Randonnee } from '../src/types';

const points = (nom: string, l: Position[]) => l.map((p) => `<${nom} lat="${p[1]}" lon="${p[0]}"/>`).join('');

describe('première position GPS', () => {
  it('au départ d’une boucle, n’annonce pas l’arrivée', () => {
    const boucle: Position[] = [[6.9, 45.45], [6.92, 45.45], [6.92, 45.46], [6.9, 45.46], [6.9, 45.45]];
    expect(situer(boucle, cumul(boucle), [6.9, 45.4501], null).d).toBeLessThan(50);
  });
  it('sur un aller-retour, prend le premier passage même loin du départ', () => {
    const aller = Array.from({ length: 101 }, (_, i): Position => [6.9 + i * 0.001, 45.45]);
    const retour = aller.slice(0, -1).reverse().map(([x, y]): Position => [x, y + 0.00002]);
    const ligne = [...aller, ...retour];
    const d = cumul(ligne);
    const r = situer(ligne, d, [6.95, 45.45003], null);
    expect(Math.abs(r.d - d[50]!)).toBeLessThan(60);
  });
});

it('ne double pas un GPX qui contient la route et la trace du même parcours', () => {
  const l: Position[] = [[6.9, 45.45], [6.92, 45.45]];
  const t = lireGpx(`<gpx><rte>${points('rtept', l)}</rte><trk><trkseg>${points('trkpt', l)}</trkseg></trk></gpx>`, 'x');
  expect(longueur(t.morceaux[0]!)).toBeCloseTo(longueur(l), 0);
});

describe('téléchargement des cartes', () => {
  afterEach(() => vi.unstubAllGlobals());
  class WorkerMort {
    onmessage: unknown = null;
    onerror: (() => void) | null = null;
    constructor() { setTimeout(() => this.onerror?.(), 0); }
    postMessage() {}
    terminate() {}
  }
  it('continue sans les workers s’ils ne se chargent pas', async () => {
    vi.stubGlobal('Worker', WorkerMort);
    vi.stubGlobal('fetch', async () => new Response('x', { headers: { 'content-type': 'image/png' } }));
    const pool = creerPool(1);
    expect((await pool.obtenir('https://exemple.test/1')).statut).toBe('ok');
    expect((await pool.obtenir('https://exemple.test/2')).statut).toBe('ok');
  }, 1000);
  it('rend la main dès la fermeture, requêtes en cours comprises', async () => {
    vi.stubGlobal('Worker', class extends WorkerMort { constructor() { super(); this.onerror = null; } });
    const pool = creerPool(1);
    const attente = pool.obtenir('https://exemple.test/1');
    pool.fermer();
    expect((await attente).statut).toBe('erreur');
    expect((await pool.obtenir('https://exemple.test/2')).statut).toBe('erreur');
  }, 1000);
});

it('ne laisse rien derrière une rando supprimée', async () => {
  const r: Randonnee = { id: 's', nom: 's', creeLe: 0, ligne: [[6, 45], [6.1, 45]], profil: [], pois: [], nuits: [], manques: [] };
  await db.enregistrerRandonnee(r);
  await db.ecrireValeur('avancement:s', 1200);
  await db.supprimerRandonnee('s');
  expect(await db.lireValeur('avancement:s')).toBeUndefined();
});
