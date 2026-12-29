// Calculs sans page ni réseau : distances, assemblage des tracés, tuiles, étapes, GPX.
export const R = 6371008.8;
const rad = d => d * Math.PI / 180;

export function distance([lon1, lat1], [lon2, lat2]) {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const versMercator = ([lon, lat]) =>
  [R_M * rad(lon), R_M * Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2))];
export const depuisMercator = ([x, y]) =>
  [x / R_M * 180 / Math.PI, (2 * Math.atan(Math.exp(y / R_M)) - Math.PI / 2) * 180 / Math.PI];
const R_M = 6378137;

/** Distances cumulées en mètres le long d'une ligne [[lon, lat], …]. */
export function cumul(ligne) {
  const d = [0];
  for (let i = 1; i < ligne.length; i++) d.push(d[i - 1] + distance(ligne[i - 1], ligne[i]));
  return d;
}

/**
 * Assemble des tronçons en morceaux continus, dans l'ordre reçu, en retournant ceux qui sont à l'envers.
 * Un écart de plus de `ecart` mètres ouvre un nouveau morceau : on n'invente jamais de chemin.
 */
export function assembler(troncons, ecart = 60) {
  const morceaux = [];
  let cur = null;
  for (const t of troncons) {
    if (t.length < 2) continue;
    if (!cur) { cur = t.slice(); continue; }
    const fin = cur[cur.length - 1];
    const essais = [
      [distance(fin, t[0]), false, false],
      [distance(fin, t[t.length - 1]), false, true],
    ];
    // Le premier tronçon peut lui-même être à l'envers.
    if (cur.premier !== false) {
      essais.push([distance(cur[0], t[0]), true, false], [distance(cur[0], t[t.length - 1]), true, true]);
    }
    const [d, retournerCur, retournerT] = essais.sort((a, b) => a[0] - b[0])[0];
    if (d > ecart) { morceaux.push(cur); cur = t.slice(); continue; }
    if (retournerCur) cur.reverse();
    const suite = retournerT ? t.slice().reverse() : t;
    cur.push(...suite.slice(d < 1 ? 1 : 0));
    cur.premier = false;
  }
  if (cur) morceaux.push(cur);
  return morceaux.map(m => m.slice());
}

/** Points espacés d'environ `pas` mètres le long de la ligne. */
export function echantillonner(ligne, pas) {
  if (!ligne.length) return [];
  const out = [ligne[0]];
  let reste = pas;
  for (let i = 1; i < ligne.length; i++) {
    let a = ligne[i - 1];
    const b = ligne[i];
    let d = distance(a, b);
    while (d >= reste) {
      const f = reste / d;
      a = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      out.push(a);
      d -= reste;
      reste = pas;
    }
    reste -= d;
  }
  const fin = ligne[ligne.length - 1];
  if (distance(out[out.length - 1], fin) > 1) out.push(fin);
  return out;
}

/** Partie de la ligne entre deux distances (mètres). */
export function extrait(ligne, de, a) {
  const d = cumul(ligne);
  const point = x => {
    let i = 1;
    while (i < d.length - 1 && d[i] < x) i++;
    const f = d[i] === d[i - 1] ? 0 : Math.min(1, Math.max(0, (x - d[i - 1]) / (d[i] - d[i - 1])));
    return [ligne[i - 1][0] + (ligne[i][0] - ligne[i - 1][0]) * f, ligne[i - 1][1] + (ligne[i][1] - ligne[i - 1][1]) * f];
  };
  return [point(de), ...ligne.filter((_, i) => d[i] > de && d[i] < a), point(a)];
}

/** Point de la ligne le plus proche de p : écart et distance depuis le départ (mètres). */
export function projeter(ligne, d, p) {
  const k = Math.cos(rad(p[1]));
  let meilleur = { ecart: Infinity, km: 0 };
  for (let i = 1; i < ligne.length; i++) {
    const a = ligne[i - 1], b = ligne[i];
    const vx = (b[0] - a[0]) * k, vy = b[1] - a[1];
    const wx = (p[0] - a[0]) * k, wy = p[1] - a[1];
    const n = vx * vx + vy * vy;
    const f = n ? Math.min(1, Math.max(0, (wx * vx + wy * vy) / n)) : 0;
    const q = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    const e = distance(p, q);
    if (e < meilleur.ecart) meilleur = { ecart: e, km: d[i - 1] + f * (d[i] - d[i - 1]) };
  }
  return meilleur;
}

export function tuile([lon, lat], z) {
  const n = 2 ** z;
  const x = Math.floor((lon + 180) / 360 * n);
  const y = Math.floor((1 - Math.asinh(Math.tan(rad(lat))) / Math.PI) / 2 * n);
  return [x, y];
}

/** Couloir plus large aux petites échelles : la vue d'ensemble reste lisible sans réseau pour peu d'images. */
export const margePour = z => z <= 11 ? 6000 : z <= 13 ? 2000 : z <= 16 ? 600 : 200;

/** Tuiles couvrant un couloir de part et d'autre de la ligne ; `marge` en mètres, ou fonction du zoom. */
export function tuilesCouloir(ligne, zooms, marge) {
  const vues = new Set();
  for (const z of zooms) {
    const m = typeof marge === 'function' ? marge(z) : marge;
    const points = echantillonner(ligne, Math.max(50, m / 2));
    for (const [lon, lat] of points) {
      const dLat = m / 111320, dLon = dLat / Math.cos(rad(lat));
      const [x1, y1] = tuile([lon - dLon, lat + dLat], z);
      const [x2, y2] = tuile([lon + dLon, lat - dLat], z);
      for (let x = x1; x <= x2; x++) for (let y = y1; y <= y2; y++) vues.add(`${z}/${x}/${y}`);
    }
  }
  return [...vues];
}

/** Dénivelés positif et négatif ; `seuil` filtre le bruit du relief. */
export function denivele(alt, seuil = 8) {
  let plus = 0, moins = 0, ref = null;
  for (const a of alt) {
    if (a === null || a === undefined) continue;
    if (ref === null) { ref = a; continue; }
    if (a - ref >= seuil) { plus += a - ref; ref = a; }
    else if (ref - a >= seuil) { moins += ref - a; ref = a; }
  }
  return { plus: Math.round(plus), moins: Math.round(moins) };
}

/**
 * Temps de marche sans pauses, en heures : 4 km/h à plat, 400 m/h en montée, 600 m/h en descente ;
 * le plus grand des temps horizontal et vertical, plus la moitié de l'autre.
 */
export function duree(metres, plus, moins) {
  const h = metres / 4000, v = plus / 400 + moins / 600;
  return Math.max(h, v) + Math.min(h, v) / 2;
}

/** Découpe [0, total] aux nuits choisies (distances en mètres) et chiffre chaque étape. */
export function etapes(total, nuits, profil) {
  const bornes = [0, ...nuits.filter(n => n.km > 100 && n.km < total - 100).map(n => n.km).sort((a, b) => a - b), total];
  return bornes.slice(1).map((fin, i) => {
    const debut = bornes[i];
    const alt = profil.filter(p => p.km >= debut && p.km <= fin).map(p => p.alt);
    const { plus, moins } = denivele(alt);
    return { debut, fin, metres: fin - debut, plus, moins, heures: duree(fin - debut, plus, moins) };
  });
}

const xml = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

export function gpx(nom, morceaux) {
  const seg = morceaux.map(m => '<trkseg>' + m.map(([lon, lat]) =>
    `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`).join('') + '</trkseg>').join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="carte-rando" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${xml(nom)}</name>${seg}</trk></gpx>\n`;
}

/** Altitude du profil à `km` mètres du départ, par interpolation ; null si inconnue. */
export function altitude(profil, km) {
  const i = profil.findIndex(p => p.km >= km);
  if (i < 0) return profil.at(-1)?.alt ?? null;
  const b = profil[i], a = profil[i - 1] ?? b;
  if (a.alt === null || b.alt === null) return null;
  return b.km === a.km ? b.alt : a.alt + (b.alt - a.alt) * (km - a.km) / (b.km - a.km);
}

/** Ce qu'il reste entre deux distances du tracé. `allure` > 1 : on marche moins vite que la référence. */
export function trajet(profil, de, a, allure = 1) {
  const metres = Math.max(0, a - de);
  const connu = profil.length > 1;
  const alt = connu ? [altitude(profil, de), ...profil.filter(p => p.km > de && p.km < a).map(p => p.alt), altitude(profil, a)] : [];
  const { plus, moins } = denivele(alt);
  return { metres, plus, moins, connu, heures: duree(metres, plus, moins) * allure };
}

/**
 * Position sur le tracé. Sur un aller-retour, deux passages se superposent : on garde celui
 * qui suit la dernière position connue.
 */
export function situer(ligne, d, p, avant = null) {
  const global = projeter(ligne, d, p);
  if (avant === null) return global;
  let meilleur = global, score = Infinity;
  for (let i = 1; i < ligne.length; i++) {
    const c = projeter(ligne.slice(i - 1, i + 1), d.slice(i - 1, i + 1), p);
    // Léger avantage à ce qui est devant : on marche vers la suite.
    const s = Math.abs(c.km - avant - 100);
    if (c.ecart <= global.ecart + 30 && s < score) { meilleur = c; score = s; }
  }
  return meilleur;
}

/** Heure du coucher du soleil (formules NOAA), calculée sans réseau ; null aux latitudes sans coucher. */
export function coucher([lon, lat], date = new Date()) {
  const jour = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const n = (jour - Date.UTC(date.getFullYear(), 0, 1)) / 86400000;
  const g = 2 * Math.PI / 365 * (n + 0.5);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const c = Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(dec)) - Math.tan(rad(lat)) * Math.tan(dec);
  if (Math.abs(c) > 1) return null;
  const minutes = 720 - 4 * (lon - Math.acos(c) * 180 / Math.PI) - eq;
  return new Date(jour + minutes * 60000);
}
