// Données demandées en direct aux services publics. Aucune clé, aucun compte.
import { assembler, depuisMercator, versMercator, distance } from './geo.js';

const WMT = 'https://hiking.waymarkedtrails.org/api/v1';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

export const URL_TUILE = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
  '&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png' +
  '&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}';

async function json(url, options) {
  const r = await fetch(url, { signal: AbortSignal.timeout(45000), ...options });
  if (!r.ok) throw new Error(`Réponse ${r.status}`);
  return r.json();
}

export const NIVEAUX = { INT: 'Européen', NAT: 'GR (national)', REG: 'GR de pays (régional)', LOC: 'PR (local)' };

const resume = r => ({ id: r.id, ref: r.ref || '', nom: r.name || r.ref || `Itinéraire ${r.id}`, niveau: r.group || 'LOC' });

export async function randosDansZone([ouest, sud, est, nord]) {
  const bbox = [...versMercator([ouest, sud]), ...versMercator([est, nord])].map(Math.round).join(',');
  return (await json(`${WMT}/list/by_area?bbox=${bbox}&limit=100`)).results.map(resume);
}

export async function chercher(texte) {
  return (await json(`${WMT}/list/search?query=${encodeURIComponent(texte)}&limit=40`)).results.map(resume);
}

/** Tous les tronçons d'un arbre d'itinéraire Waymarked Trails, dans l'ordre ; les variantes sont ignorées. */
export function troncons(noeud, out = []) {
  if (noeud.geometry?.coordinates) out.push(noeud.geometry.coordinates.map(depuisMercator));
  for (const n of noeud.main || []) troncons(n, out);
  for (const n of noeud.ways || []) troncons(n, out);
  return out;
}

export async function itineraire(id) {
  try {
    const d = await json(`${WMT}/details/relation/${id}`);
    const morceaux = assembler(troncons(d.route));
    if (!morceaux.length) throw new Error('Tracé vide');
    return { id, nom: d.name || d.ref, ref: d.ref || '', morceaux, site: d.url || '' };
  } catch (erreur) {
    // Secours : la même relation OpenStreetMap, lue par Overpass.
    const q = `[out:json][timeout:40];relation(${Number(id)});out tags;way(r);out geom;`;
    const d = await json(OVERPASS, { method: 'POST', body: new URLSearchParams({ data: q }) });
    const rel = d.elements.find(e => e.type === 'relation');
    const morceaux = assembler(d.elements.filter(e => e.type === 'way').map(w => w.geometry.map(p => [p.lon, p.lat])));
    if (!morceaux.length) throw erreur;
    return { id, nom: rel?.tags?.name || `Itinéraire ${id}`, ref: rel?.tags?.ref || '', morceaux, site: rel?.tags?.website || '' };
  }
}

/** Refuges, gîtes d'étape et cabanes de refuges.info (CC BY-SA). */
export async function refuges([ouest, sud, est, nord]) {
  const bbox = [ouest, sud, est, nord].map(v => v.toFixed(4)).join(',');
  const d = await json(`https://www.refuges.info/api/bbox?bbox=${bbox}&type_points=cabane,refuge,gite&nb_points=all&detail=simple&format=geojson`);
  return d.features.map(f => ({
    id: f.id,
    nom: f.properties.nom,
    type: f.properties.type?.valeur || 'abri',
    alt: f.properties.coord?.alt ?? null,
    places: f.properties.places?.valeur || null,
    etat: f.properties.etat?.valeur || '',
    lien: /^https:\/\/www\.refuges\.info\//.test(f.properties.lien) ? f.properties.lien : '',
    pos: f.geometry.coordinates,
  }));
}

/** Refuges le long d'un tracé : une seule demande pour son emprise, puis tri par distance au chemin. */
export async function refugesProches(ligne, projeter, d, marge = 800) {
  const lons = ligne.map(p => p[0]), lats = ligne.map(p => p[1]);
  const m = marge / 70000;
  const bbox = [Math.min(...lons) - m, Math.min(...lats) - m, Math.max(...lons) + m, Math.max(...lats) + m];
  return (await refuges(bbox))
    .map(r => ({ ...r, ...projeter(ligne, d, r.pos) }))
    .filter(r => r.ecart <= marge)
    .sort((a, b) => a.km - b.km);
}

/** Profil altimétrique IGN : un point tous les `pas` mètres environ. */
export async function profil(points) {
  const out = [];
  let km = 0;
  for (let i = 0; i < points.length; i += 100) {
    const lot = points.slice(i, i + 100);
    const q = new URLSearchParams({
      lon: lot.map(p => p[0].toFixed(6)).join('|'),
      lat: lot.map(p => p[1].toFixed(6)).join('|'),
      resource: 'ign_rge_alti_wld', zonly: 'true',
    });
    const { elevations } = await json(`https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json?${q}`);
    lot.forEach((p, j) => {
      if (i + j) km += distance(points[i + j - 1], p);
      // L'IGN répond -99999 hors de sa couverture.
      out.push({ km, alt: elevations[j] > -1000 ? elevations[j] : null });
    });
  }
  return out;
}
