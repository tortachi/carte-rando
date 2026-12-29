// Échappatoires : par quels sentiers quitter le parcours pour atteindre une route ouverte aux voitures.
// Le réseau vient de la BD TOPO ; on cherche le chemin le plus rapide depuis chaque carrefour du tracé.
import type { Position, Sortie } from '../../types';
import { distance } from '../geo';
import { denivele } from '../temps';
import { creerProche, emprises, lireCouche, parLots, type Entite } from './bdtopo';

/** Au-delà, la quantité de sentiers à lire devient trop grande pour un téléphone. */
const MARGE = 2500;
const SUR_TRACE = 40;
/** Écart minimal entre deux échappatoires, le long du tracé. */
const ESPACEMENT = 750;
const MAX_HEURES = 2.5;
const ROUTES = ['Route à 1 chaussée', 'Route à 2 chaussées'];
const FILTRE = "nature IN ('Sentier','Chemin','Escalier','Route empierrée','Route à 1 chaussée','Route à 2 chaussées')";
const CHAMPS = 'cleabs,nature,etat_de_l_objet,acces_vehicule_leger,cpx_numero,nom_collaboratif_gauche,geometrie';

interface Arete {
  a: number;
  b: number;
  points: Position[];
  metres: number;
  /** Montée dans le sens a → b, puis b → a. */
  montee: [number, number];
}

/** File de priorité : tas binaire de [coût, nœud]. */
class Tas {
  private t: [number, number][] = [];
  ajouter(x: [number, number]) {
    let i = this.t.push(x) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.t[p]![0] <= x[0]) break;
      this.t[i] = this.t[p]!;
      i = p;
    }
    this.t[i] = x;
  }
  retirer(): [number, number] | undefined {
    const tete = this.t[0];
    const x = this.t.pop();
    if (!tete || !x || !this.t.length) return tete;
    let i = 0;
    for (;;) {
      let f = 2 * i + 1;
      if (f >= this.t.length) break;
      if (f + 1 < this.t.length && this.t[f + 1]![0] < this.t[f]![0]) f++;
      if (this.t[f]![0] >= x[0]) break;
      this.t[i] = this.t[f]!;
      i = f;
    }
    this.t[i] = x;
    return tete;
  }
}

export function trouverSorties(entites: Entite[], ligne: Position[]): Sortie[] {
  const noeuds: Position[] = [];
  const indices = new Map<string, number>();
  const noeud = (p: number[]): number => {
    const cle = `${p[0]!.toFixed(6)},${p[1]!.toFixed(6)}`;
    let i = indices.get(cle);
    if (i === undefined) {
      i = noeuds.push([p[0]!, p[1]!]) - 1;
      indices.set(cle, i);
    }
    return i;
  };
  const aretes: Arete[] = [];
  const voisins: number[][] = [];
  const routes = new Map<number, string>();
  const vues = new Set<unknown>();
  for (const { properties: p, geometry } of entites) {
    if (vues.has(p.cleabs) || !geometry || geometry.type !== 'LineString') continue;
    vues.add(p.cleabs);
    if (p.etat_de_l_objet && p.etat_de_l_objet !== 'En service') continue;
    const c = geometry.coordinates as number[][];
    if (c.length < 2) continue;
    const a = noeud(c[0]!);
    const b = noeud(c.at(-1)!);
    const points = c.map((x): Position => [x[0]!, x[1]!]);
    // L'IGN écrit -1000 quand l'altitude est inconnue.
    const z = denivele(c.map((x) => (x[2] !== undefined && x[2] > -500 ? x[2] : null)), 3);
    const metres = points.reduce((s, x, i) => (i ? s + distance(points[i - 1]!, x) : 0), 0);
    const i = aretes.push({ a, b, points, metres, montee: [z.plus, z.moins] }) - 1;
    (voisins[a] ??= []).push(i);
    (voisins[b] ??= []).push(i);
    if (ROUTES.includes(String(p.nature)) && (!p.acces_vehicule_leger || p.acces_vehicule_leger === 'Libre')) {
      const nom = String(p.cpx_numero || p.nom_collaboratif_gauche || '').trim() || 'route';
      for (const n of [a, b]) if (!routes.has(n) || routes.get(n) === 'route') routes.set(n, nom);
    }
  }

  // Dijkstra depuis toutes les routes à la fois ; le marcheur, lui, va dans l'autre sens.
  const cout = new Float64Array(noeuds.length).fill(Infinity);
  const suite = new Int32Array(noeuds.length).fill(-1);
  const tas = new Tas();
  for (const n of routes.keys()) {
    cout[n] = 0;
    tas.ajouter([0, n]);
  }
  for (let x = tas.retirer(); x; x = tas.retirer()) {
    const [c, n] = x;
    if (c > cout[n]!) continue;
    for (const i of voisins[n] ?? []) {
      const e = aretes[i]!;
      const autre = e.a === n ? e.b : e.a;
      const montee = e.a === autre ? e.montee[0] : e.montee[1];
      const total = c + e.metres / 3000 + montee / 400;
      if (total < cout[autre]! && total <= MAX_HEURES) {
        cout[autre] = total;
        suite[autre] = i;
        tas.ajouter([total, autre]);
      }
    }
  }

  const proche = creerProche(ligne, SUR_TRACE);
  const surTrace = noeuds.map((p, i) => (cout[i]! < Infinity ? proche(p) : null));
  const candidates: (Sortie & { cout: number })[] = [];
  surTrace.forEach((ici, depart) => {
    if (!ici) return;
    const trace: Position[] = [noeuds[depart]!];
    let [n, metres, plus, moins] = [depart, 0, 0, 0];
    while (suite[n]! >= 0) {
      const e = aretes[suite[n]!]!;
      const direct = e.a === n;
      n = direct ? e.b : e.a;
      // Le chemin suit encore le parcours : un carrefour plus loin fera mieux l'affaire.
      if (surTrace[n]) return;
      metres += e.metres;
      plus += e.montee[direct ? 0 : 1];
      moins += e.montee[direct ? 1 : 0];
      trace.push(...(direct ? e.points : e.points.slice().reverse()).slice(1));
    }
    candidates.push({
      id: `s${depart}`, d: ici.d, route: routes.get(n)!, metres: Math.round(metres), plus, moins, cout: cout[depart]!,
      trace: trace.map(([x, y]): Position => [Number(x.toFixed(5)), Number(y.toFixed(5))]),
    });
  });
  const retenues: typeof candidates = [];
  for (const c of candidates.sort((x, y) => x.cout - y.cout)) {
    if (retenues.every((r) => Math.abs(r.d - c.d) >= ESPACEMENT)) retenues.push(c);
  }
  return retenues.sort((a, b) => a.d - b.d).map(({ cout: _cout, ...s }) => s);
}

export async function sortiesLeLong(ligne: Position[]): Promise<Sortie[]> {
  const lots = await parLots(emprises(ligne, MARGE), (e) => lireCouche('troncon_de_route', e, FILTRE, CHAMPS), 3);
  return trouverSorties(lots.flat(), ligne);
}
