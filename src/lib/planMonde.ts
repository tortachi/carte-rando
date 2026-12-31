// Dessine une image de carte là où l'IGN n'en a pas : données OpenStreetMap (OpenFreeMap), ombrage et courbes de niveau.
// L'image est ensuite gardée hors ligne comme les autres. Conditions d'OpenFreeMap : 3 000 tuiles au plus par
// téléchargement lancé par l'utilisateur, 4 demandes à la fois.
import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { interroger } from './http';
import { COTE_TERRAIN, creerToile, lireTerrain, memoire, ZOOM_TERRAIN } from './sources/terrarium';

type Dessin = ReturnType<typeof creerToile>['dessin'];

/** Unité de dessin : deux fois la taille affichée. */
const COTE = 512;
/** Points vraiment dessinés par unité : trois fois la taille affichée, la finesse d'un téléphone, et un niveau de zoom en moins à garder. */
const GRAIN = 1.5;
/** Six fois plus léger que le PNG, sans défaut visible à cette finesse. */
const FORMAT = { type: 'image/jpeg', quality: 0.85 };
export const ZOOM_MAX_MONDE = 15;
export const MAX_TUILES_MONDE = 3000;
/** Mesuré sur l'île de Skye, arrondi au-dessus. */
export const OCTETS_PAR_TUILE_MONDE = 140_000;
const ZOOM_VECTEUR = 14;
const CATALOGUE = 'https://tiles.openfreemap.org/planet';
export const ATTRIBUTION_MONDE = '© OpenFreeMap © OpenMapTiles, données OpenStreetMap ; relief : Terrain Tiles (Mapzen), EU-DEM, SRTM';

/** Une demande à la fois dans chaque worker : trois workers et la page restent sous la limite de quatre. */
let file: Promise<unknown> = Promise.resolve();
function aTour<T>(faire: () => Promise<T>): Promise<T> {
  const p = file.then(faire, faire);
  file = p.catch(() => {});
  return p;
}

let gabarit: Promise<string> | undefined;
/** L'adresse contient la date des données : elle change chaque semaine. */
const lireGabarit = (): Promise<string> => {
  gabarit ??= interroger(CATALOGUE).then(async (r) => {
    const adresse = ((await r.json()) as { tiles?: string[] }).tiles?.[0];
    if (!adresse?.startsWith('https://tiles.openfreemap.org/')) throw new Error('Carte du monde indisponible.');
    return adresse;
  });
  gabarit.catch(() => {
    gabarit = undefined;
  });
  return gabarit;
};

const lireVecteurs = memoire((z, x, y) => aTour(async () => {
  const r = await interroger((await lireGabarit()).replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
  if (r.status === 404 || r.status === 204) return new VectorTile(new PbfReader(new Uint8Array()));
  if (!r.ok) throw new Error(`Carte du monde : ${r.status}`);
  return new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer())));
}), 12);

const SOLS: Record<string, string> = { wood: '#cbe0b8', grass: '#e6eed6', wetland: '#d5e5df', rock: '#dedad2', sand: '#f3e8c8', farmland: '#f3efdd', ice: '#e8f4fa' };
const ROUTES: Record<string, { fond: string; bord: string; largeur: number }> = {
  motorway: { fond: '#f2a65a', bord: '#b5651d', largeur: 9 }, trunk: { fond: '#f6b26b', bord: '#b5651d', largeur: 8 },
  primary: { fond: '#f9cb6c', bord: '#b08030', largeur: 7 }, secondary: { fond: '#fbe38e', bord: '#a89040', largeur: 6 },
  tertiary: { fond: '#fff6c0', bord: '#9a9270', largeur: 5 }, minor: { fond: '#ffffff', bord: '#9a9a90', largeur: 4 }, service: { fond: '#ffffff', bord: '#b0b0a8', largeur: 2.5 },
};

/** Écart entre deux courbes de niveau, en mètres ; 0 : pas de courbes à cette échelle. */
export const ecartCourbes = (z: number): number => (z >= 14 ? 20 : z === 13 ? 50 : z === 12 ? 100 : 0);

/** Segments de la courbe `niveau` dans une grille d'altitudes de `n` points de côté (« marching squares »). */
export function courbe(grille: Float32Array, n: number, niveau: number): [number, number, number, number][] {
  const sortie: [number, number, number, number][] = [];
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const [a, b, c, d] = [grille[j * n + i]!, grille[j * n + i + 1]!, grille[(j + 1) * n + i + 1]!, grille[(j + 1) * n + i]!];
      const coupes: [number, number][] = [];
      const t = (p: number, q: number) => (niveau - p) / (q - p);
      if (a < niveau !== b < niveau) coupes.push([i + t(a, b), j]);
      if (b < niveau !== c < niveau) coupes.push([i + 1, j + t(b, c)]);
      if (d < niveau !== c < niveau) coupes.push([i + t(d, c), j + 1]);
      if (a < niveau !== d < niveau) coupes.push([i, j + t(a, d)]);
      for (let k = 0; k + 1 < coupes.length; k += 2) sortie.push([...coupes[k]!, ...coupes[k + 1]!]);
    }
  }
  return sortie;
}

/** Courbe douce (Catmull-Rom) qui passe par `b` et `c` : en ligne droite, l'ombrage montrerait des facettes. */
export const adoucir = (a: number, b: number, c: number, d: number, t: number): number =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

async function terrain(z: number, x: number, y: number): Promise<{ grille: Float32Array; n: number }> {
  const zt = Math.min(z, ZOOM_TERRAIN);
  const cote = COTE_TERRAIN / 2 ** (z - zt);
  const n = 129;
  const pas = cote / (n - 1);
  // En points d'altitude, comptés depuis le coin nord-ouest du monde.
  const [ox, oy] = [x * cote - 0.5, y * cote - 0.5];
  // Au bord d'une tuile, le point suivant est chez la voisine : sans elle, une couture apparaît sur la carte.
  const tuiles = new Map<string, Float32Array>();
  const [i0, i1, j0, j1] = [ox - 1, ox + cote + 2, oy - 1, oy + cote + 2].map((v) => Math.floor(v / COTE_TERRAIN)) as [number, number, number, number];
  await Promise.all(Array.from({ length: (i1 - i0 + 1) * (j1 - j0 + 1) }, async (_, k) => {
    const [a, b] = [i0 + (k % (i1 - i0 + 1)), j0 + Math.floor(k / (i1 - i0 + 1))];
    const m = 2 ** zt;
    if (b >= 0 && b < m) tuiles.set(`${a}/${b}`, await lireTerrain(zt, ((a % m) + m) % m, b));
  }));
  const lire = (i: number, j: number): number => {
    const [a, b] = [Math.floor(i / COTE_TERRAIN), Math.floor(j / COTE_TERRAIN)];
    return tuiles.get(`${a}/${b}`)?.[(j - b * COTE_TERRAIN) * COTE_TERRAIN + i - a * COTE_TERRAIN] ?? 0;
  };
  const grille = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [X, Y] = [ox + i * pas, oy + j * pas];
      const [a, b] = [Math.floor(X), Math.floor(Y)];
      const [u, v] = [X - a, Y - b];
      const rang = (k: number) => adoucir(lire(a - 1, k), lire(a, k), lire(a + 1, k), lire(a + 2, k), u);
      grille[j * n + i] = adoucir(rang(b - 1), rang(b), rang(b + 1), rang(b + 2), v);
    }
  }
  return { grille, n };
}

/** Ombre d'un soleil au nord-ouest, comme sur les cartes de montagne. */
function ombrer(g: Dessin, { grille, n }: { grille: Float32Array; n: number }, metresParPas: number) {
  const { toile, dessin } = creerToile(n - 1);
  const image = dessin.createImageData(n - 1, n - 1);
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const k = j * n + i;
      const est = (grille[k + 1]! - grille[k]!) / metresParPas;
      const sud = (grille[k + n]! - grille[k]!) / metresParPas;
      const lumiere = (1 + (est + sud) * 0.7) / Math.sqrt(1 + est * est + sud * sud) - 1;
      const o = (j * (n - 1) + i) * 4;
      const v = lumiere > 0 ? 255 : 40;
      image.data[o] = image.data[o + 1] = image.data[o + 2] = v;
      image.data[o + 3] = Math.min(110, Math.abs(lumiere) * 150);
    }
  }
  dessin.putImageData(image, 0, 0);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(toile, 0, 0, COTE, COTE);
}

function tracerCourbes(g: Dessin, { grille, n }: { grille: Float32Array; n: number }, ecart: number) {
  let [bas, haut] = [Infinity, -Infinity];
  for (const a of grille) {
    if (a < bas) bas = a;
    if (a > haut) haut = a;
  }
  const e = COTE / (n - 1);
  g.strokeStyle = '#a9713f';
  for (let niveau = Math.max(ecart, Math.ceil(bas / ecart) * ecart); niveau <= haut; niveau += ecart) {
    const maitresse = niveau % (ecart * 5) === 0;
    g.lineWidth = maitresse ? 1.6 : 0.8;
    g.globalAlpha = maitresse ? 0.8 : 0.5;
    g.beginPath();
    for (const [a, b, c, d] of courbe(grille, n, niveau)) {
      g.moveTo(a * e, b * e);
      g.lineTo(c * e, d * e);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
}

export async function dessinerTuile(z: number, x: number, y: number): Promise<Blob> {
  const zv = Math.min(z, ZOOM_VECTEUR);
  const f = 2 ** (z - zv);
  const [vecteurs, relief] = await Promise.all([lireVecteurs(zv, Math.floor(x / f), Math.floor(y / f)), terrain(z, x, y)]);
  const { toile, dessin: g } = creerToile(COTE * GRAIN);
  g.scale(GRAIN, GRAIN);
  const [dx, dy] = [x % f, y % f];

  const objets = function* (couche: string): Generator<{ o: VectorTileFeature; e: number; p: Record<string, unknown> }> {
    const c = vecteurs.layers[couche];
    for (let i = 0; c && i < c.length; i++) {
      const o = c.feature(i);
      yield { o, e: (COTE * f) / o.extent, p: o.properties };
    }
  };
  const chemin = (o: VectorTileFeature, e: number, ferme: boolean) => {
    g.beginPath();
    for (const anneau of o.loadGeometry()) {
      anneau.forEach((q, i) => (i ? g.lineTo : g.moveTo).call(g, q.x * e - dx * COTE, q.y * e - dy * COTE));
      if (ferme) g.closePath();
    }
  };
  const remplir = (couche: string, couleur: (p: Record<string, unknown>) => string | undefined) => {
    for (const { o, e, p } of objets(couche)) {
      const c = o.type === 3 && couleur(p);
      if (!c) continue;
      chemin(o, e, true);
      g.fillStyle = c;
      g.fill();
    }
  };

  g.fillStyle = '#f6f3ea';
  g.fillRect(0, 0, COTE, COTE);
  g.lineJoin = g.lineCap = 'round';
  remplir('landcover', (p) => SOLS[String(p.class)]);
  remplir('landuse', (p) => (['residential', 'commercial', 'industrial', 'retail'].includes(String(p.class)) ? '#e6e0da' : undefined));
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z)));
  ombrer(g, relief, (40_075_017 * Math.cos(lat)) / 2 ** z / (relief.n - 1));
  if (ecartCourbes(z)) tracerCourbes(g, relief, ecartCourbes(z));
  // Après les courbes : le fond de la mer n'intéresse personne.
  remplir('water', () => '#a9cfe8');
  for (const { o, e, p } of objets('waterway')) {
    if (p.brunnel === 'tunnel') continue;
    chemin(o, e, false);
    g.strokeStyle = '#6aa9d2';
    g.lineWidth = p.class === 'river' ? 3 : z >= 13 ? 1.5 : 0.8;
    g.setLineDash(p.intermittent ? [6, 5] : []);
    g.stroke();
  }
  g.setLineDash([]);
  if (z >= 14) remplir('building', () => '#8f8478');

  const taille = z >= 15 ? 1.3 : z >= 14 ? 1 : z >= 12 ? 0.7 : 0.45;
  const voies = [...objets('transportation')].filter(({ o, p }) => o.type === 2 && p.brunnel !== 'tunnel');
  for (const passe of ['bord', 'fond'] as const) {
    for (const { o, e, p } of voies) {
      const r = ROUTES[String(p.class)];
      if (!r) continue;
      chemin(o, e, false);
      g.strokeStyle = r[passe];
      g.lineWidth = r.largeur * taille + (passe === 'bord' ? 2 : 0);
      g.stroke();
    }
  }
  for (const { o, e, p } of voies) {
    const c = String(p.class);
    const [couleur, largeur, tirets] =
      c === 'track' ? ['#7a5230', 2.4, [14, 5]]
        : c === 'path' ? ['#5b3216', 2.2, p.subclass === 'steps' ? [2, 4] : [8, 6]]
          : c === 'rail' || c === 'transit' ? ['#444', 2, []]
            : c === 'ferry' ? ['#3f78a8', 1.6, [10, 8]] : [null, 0, []] as [string | null, number, number[]];
    if (!couleur) continue;
    chemin(o, e, false);
    g.setLineDash(tirets as number[]);
    g.strokeStyle = couleur as string;
    g.lineWidth = (largeur as number) * Math.max(0.7, taille);
    g.stroke();
  }
  g.setLineDash([]);

  // Noms : les plus importants d'abord, jamais l'un sur l'autre, et toujours entiers dans l'image.
  const pris: [number, number, number, number][] = [];
  const ecrire = (texte: string, px: number, py: number, corps: number, couleur: string, style = '') => {
    g.font = `${style} ${corps}px system-ui, "Noto Sans", sans-serif`;
    const l = g.measureText(texte).width / 2 + 4;
    if (l * 2 > COTE) return;
    const cx = Math.min(COTE - l, Math.max(l, px));
    const cy = Math.min(COTE - corps, Math.max(corps, py));
    const b: [number, number, number, number] = [cx - l, cy - corps * 0.7, cx + l, cy + corps * 0.7];
    if (pris.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return;
    pris.push(b);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.strokeStyle = 'rgba(255,255,255,.9)';
    g.lineWidth = 5;
    g.strokeText(texte, cx, cy);
    g.fillStyle = couleur;
    g.fillText(texte, cx, cy);
  };
  const points = function* (couche: string) {
    const tout = [...objets(couche)].filter(({ o }) => o.type === 1).sort((a, b) => Number(a.p.rank ?? 99) - Number(b.p.rank ?? 99));
    for (const { o, e, p } of tout) {
      const q = o.loadGeometry()[0]?.[0];
      const nom = String(p['name:latin'] ?? p.name ?? '');
      // Un point de la marge appartient à l'image voisine, qui l'écrira.
      if (!q || q.x < 0 || q.y < 0 || q.x >= o.extent || q.y >= o.extent) continue;
      const [px, py] = [q.x * e - dx * COTE, q.y * e - dy * COTE];
      if (px >= 0 && py >= 0 && px < COTE && py < COTE) yield { p, nom, px, py };
    }
  };
  for (const { p, nom, px, py } of points('place')) {
    const c = String(p.class);
    const corps = { city: 32, town: 28, village: 24, island: 24, hamlet: 20, suburb: 20 }[c] ?? (z >= 14 ? 18 : 0);
    if (nom && corps && (z >= 12 || !['hamlet', 'suburb'].includes(c))) ecrire(nom, px, py, corps, '#222', c === 'island' ? 'italic' : '600');
  }
  for (const { p, nom, px, py } of points('mountain_peak')) {
    if (z < 11 || !['peak', 'volcano', 'saddle'].includes(String(p.class))) continue;
    const col = p.class === 'saddle';
    g.fillStyle = '#5b3216';
    g.beginPath();
    if (col) g.arc(px, py, 4, 0, 7);
    else {
      g.moveTo(px, py - 7);
      g.lineTo(px + 7, py + 5);
      g.lineTo(px - 7, py + 5);
    }
    g.fill();
    const texte = [nom, typeof p.ele === 'number' ? `${Math.round(p.ele)}` : ''].filter(Boolean).join(' ');
    if (texte) ecrire(texte, px, py + 18, 18, '#5b3216');
  }
  if (z >= 12) for (const { nom, px, py } of points('water_name')) if (nom) ecrire(nom, px, py, 18, '#2f6690', 'italic');

  return 'convertToBlob' in toile
    ? toile.convertToBlob(FORMAT)
    : new Promise((ok, ko) => toile.toBlob((b) => (b ? ok(b) : ko(new Error('Image impossible.'))), FORMAT.type, FORMAT.quality));
}
