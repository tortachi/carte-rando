// Vue du parcours en relief (MapLibre). Relief et cartes viennent du téléphone : elle marche aussi sans réseau.
import { useEffect, useRef, useState } from 'react';
import { addProtocol, Map as Carte3D, Marker, Popup, removeProtocol, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { getBlobByKey } from 'leaflet.offline';
import { useFigee } from '../hooks/useFigee';
import { noter, noterDans } from '../lib/erreurs';
import { finesseUtile } from '../lib/finesse';
import { auPlus } from '../lib/http';
import { LONGUEUR_MAX_M } from '../lib/partage';
import { memoire } from '../lib/sources/terrarium';
import { enregistrerRelief, lireRelief, lireTuileRelief } from '../lib/db';
import { demanderTuile } from '../lib/demander';
import { FOND_MARCHE, fondPour } from '../lib/fonds';
import { cumul, echantillonner, longueur } from '../lib/geo';
import { CATEGORIES } from '../lib/lieux';
import { demanderRelief, finsSous, tuilesReliefFin, type Relief } from '../lib/relief';
import { loinDeFrance } from '../lib/territoires';
import { cleTuile } from '../lib/tiles';
import type { Position, Randonnee } from '../types';

setWorkerUrl(urlWorker);

const COTE = 256;
/** À partir de ce niveau d'image, le relief fin se voit. */
const ZOOM_FIN = 12;
const ATTENTE_MS = 6000;
const PHOTOS =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS' +
  '&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}';
/** Durée du survol, en secondes, selon la longueur. */
const dureeSurvol = (m: number) => Math.min(120, Math.max(25, m / 250));

interface Adresse { z: number; x: number; y: number }
const lireAdresse = (url: string): Adresse => {
  const [z, x, y] = url.split('://')[1]!.split('/').map(Number);
  return { z: z!, x: x!, y: y! };
};

/** Tuile d'altitudes au format « terrarium » attendu par MapLibre, calculée depuis le relief gardé. */
function tuileRelief(relief: Relief, { z, x, y }: Adresse): ImageData {
  const image = new ImageData(COTE, COTE);
  const n = 2 ** z;
  let connue = 0;
  for (let j = 0; j < COTE; j++) {
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (j + 0.5) / COTE)) / n))) * 180) / Math.PI;
    for (let i = 0; i < COTE; i++) {
      // Hors du relief gardé, on prolonge la dernière altitude connue : pas de falaise au bord.
      connue = relief.altitude([((x + (i + 0.5) / COTE) / n) * 360 - 180, lat]) ?? connue;
      const v = connue + 32768;
      const k = (j * COTE + i) * 4;
      image.data[k] = v >> 8;
      image.data[k + 1] = v & 255;
      image.data[k + 2] = (v % 1) * 256;
      image.data[k + 3] = 255;
    }
  }
  return image;
}

/** Relief fin sous une image, lu sur le téléphone ou, avec du réseau, demandé une seule fois et gardé. */
function affineur(relief: Relief, ligne: Position[], reseau: boolean): (a: Adresse) => Promise<unknown> {
  const utiles = new Set(loinDeFrance(ligne) || longueur(ligne) > LONGUEUR_MAX_M ? [] : tuilesReliefFin(ligne));
  const lus = new Map<string, Promise<void>>();
  const lire = async (k: string) => {
    let t = await lireTuileRelief(k);
    if (!t && reseau && navigator.onLine) {
      t = await demanderRelief(k);
      await enregistrerRelief(k, t).catch(noterDans('relief fin gardé')); // téléphone plein : il sert quand même
    }
    if (t) relief.affiner(k, t);
  };
  return (a) => Promise.all(finsSous(a).filter((k) => utiles.has(k)).map((k) => {
    // Sans réponse à temps, le relief ordinaire suffit.
    if (!lus.has(k)) lus.set(k, lire(k).catch(noterDans('relief fin')));
    return auPlus(ATTENTE_MS, lus.get(k)!, undefined);
  }));
}

interface Props {
  rando: Randonnee;
  /** En marche : rien de plus à télécharger. */
  leger: boolean;
  position: Position | null;
  surFermer: () => void;
}

export default function Vue3D({ rando: recue, leger, position, surFermer }: Props) {
  const rando = useFigee(recue);
  const conteneur = useRef<HTMLDivElement>(null);
  const carte = useRef<Carte3D | null>(null);
  const boite = useRef<HTMLDivElement>(null);
  const [etat, setEtat] = useState('Préparation du relief…');
  const [photo, setPhoto] = useState(false);
  const [survol, setSurvol] = useState(false);

  useEffect(() => {
    let abandonne = false;
    let m: Carte3D | undefined;
    const fond = fondPour(FOND_MARCHE, rando.ligne);
    const fin = !leger && navigator.onLine && finesseUtile();
    const relief3D = { type: 'raster-dem' as const, tiles: ['relief://{z}/{x}/{y}'], tileSize: COTE, encoding: 'terrarium' as const, minzoom: 7, maxzoom: 14 };
    void (async () => {
      const relief = await lireRelief(rando.ligne);
      if (abandonne) return;
      if (!relief) return setEtat('Relief pas encore sur le téléphone : touchez « Actualiser » dans « Préparer », avec du réseau.');
      const affiner = affineur(relief, rando.ligne, fin);
      // Le terrain et son ombrage lisent les mêmes images.
      const lireImage = memoire(async (z, x, y) => {
        if (z >= ZOOM_FIN) await affiner({ z, x, y });
        return tuileRelief(relief, { z, x, y });
      }, 40);
      addProtocol('relief', async ({ url }) => {
        const { z, x, y } = lireAdresse(url);
        return { data: await createImageBitmap(await lireImage(z, x, y)) };
      });
      addProtocol('plan', async ({ url }) => {
        const cle = cleTuile(fond.url, lireAdresse(url));
        const gardee = await getBlobByKey(cle);
        if (gardee) return { data: await gardee.arrayBuffer() };
        const r = await demanderTuile(cle);
        if (r.statut !== 'ok') throw new Error('Image absente'); // MapLibre agrandit alors une image plus large
        return { data: await r.blob.arrayBuffer() };
      });
      const lons = rando.ligne.map((p) => p[0]);
      const lats = rando.ligne.map((p) => p[1]);
      const mini = (t: number[]) => t.reduce((a, b) => Math.min(a, b));
      const maxi = (t: number[]) => t.reduce((a, b) => Math.max(a, b));
      const [o, s, e, n] = [mini(lons), mini(lats), maxi(lons), maxi(lats)];
      m = new Carte3D({
        container: conteneur.current!,
        bounds: [[o, s], [e, n]],
        fitBoundsOptions: { padding: 40 },
        maxBounds: [[o - 0.25, s - 0.18], [e + 0.25, n + 0.18]],
        pitch: 60,
        maxPitch: 78,
        attributionControl: { compact: true },
        style: {
          version: 8,
          sources: {
            relief: relief3D,
            ombre: relief3D,
            plan: { type: 'raster', tiles: ['plan://{z}/{x}/{y}'], tileSize: fin && fond === FOND_MARCHE ? 192 : COTE, minzoom: fond.zoomMin!, maxzoom: fond.zoomMax, attribution: fond.attribution },
            photo: { type: 'raster', tiles: [PHOTOS], tileSize: fin ? COTE / 2 : COTE, minzoom: 6, maxzoom: 19, attribution: '© IGN' },
            trace: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: rando.ligne } } },
            ici: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          },
          layers: [
            { id: 'fond', type: 'background', paint: { 'background-color': '#dfe6dc' } },
            { id: 'plan', type: 'raster', source: 'plan' },
            { id: 'ombre', type: 'hillshade', source: 'ombre', paint: { 'hillshade-exaggeration': 0.2, 'hillshade-shadow-color': '#39433f' } },
            { id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' } },
            { id: 'bord', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 8 } },
            { id: 'trace', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#b4235a', 'line-width': 4 } },
            { id: 'ici', type: 'circle', source: 'ici', paint: { 'circle-radius': 9, 'circle-color': '#e8590c', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } },
          ],
          terrain: { source: 'relief', exaggeration: 1.2 },
          sky: { 'sky-color': '#7db4e6', 'horizon-color': '#e8f0f4', 'fog-color': '#e8f0f4', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8 },
        },
      });
      m.on('load', () => !abandonne && setEtat(''));
      const reperes = [
        ...rando.pois.filter((p) => p.type === 'refuge').map((p) => ({ signe: '🏠', nom: p.nom, position: p.position })),
        ...(rando.lieux ?? []).filter((l) => l.categorie !== 'eau').map((l) => ({ signe: CATEGORIES[l.categorie].signe, nom: l.nom, position: l.position })),
      ];
      for (const r of reperes) {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'repere';
        element.textContent = r.signe;
        element.setAttribute('aria-label', r.nom);
        new Marker({ element, opacityWhenCovered: '0' }).setLngLat(r.position).setPopup(new Popup({ offset: 16 }).setText(r.nom)).addTo(m);
      }
      carte.current = m;
    })().catch((e) => {
      noter('vue 3D', e);
      if (!abandonne) setEtat('La vue 3D ne fonctionne pas sur cet appareil.');
    });
    boite.current?.focus();
    return () => {
      abandonne = true;
      carte.current = null;
      m?.remove();
      removeProtocol('relief');
      removeProtocol('plan');
    };
  }, [rando, leger]);

  useEffect(() => {
    if (etat) return;
    void (carte.current?.getSource('ici') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: position ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: position } }] : [],
    });
  }, [position, etat]);

  useEffect(() => {
    if (!etat) carte.current?.setLayoutProperty('photo', 'visibility', photo ? 'visible' : 'none');
  }, [photo, etat]);

  // Survol : la caméra suit le tracé en regardant 600 m plus loin.
  useEffect(() => {
    const m = carte.current;
    if (!survol || !m) return;
    const points = echantillonner(rando.ligne, 100);
    const d = cumul(points);
    const total = d.at(-1)!;
    const a = (x: number): Position => {
      const i = Math.min(points.length - 2, Math.max(0, Math.floor(x / 100)));
      const f = Math.min(1, Math.max(0, (x - d[i]!) / (d[i + 1]! - d[i]! || 1)));
      const [p, q] = [points[i]!, points[i + 1]!];
      return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
    };
    let image = 0;
    let debut: number | undefined;
    let cap: number | undefined;
    const avancer = (t: number) => {
      debut ??= t;
      const x = ((t - debut) / 1000 / dureeSurvol(total)) * total;
      if (x >= total) return setSurvol(false);
      const [ici, loin] = [a(x), a(Math.min(total, x + 600))];
      const vise = (Math.atan2((loin[0] - ici[0]) * Math.cos((ici[1] * Math.PI) / 180), loin[1] - ici[1]) * 180) / Math.PI;
      // Virages adoucis, par le plus court côté.
      cap = cap === undefined ? vise : cap + ((((vise - cap) % 360) + 540) % 360 - 180) * 0.03;
      m.jumpTo({ center: ici, bearing: cap, pitch: 65, zoom: 14 });
      image = requestAnimationFrame(avancer);
    };
    image = requestAnimationFrame(avancer);
    const arreter = () => setSurvol(false);
    m.on('mousedown', arreter);
    m.on('touchstart', arreter);
    return () => {
      cancelAnimationFrame(image);
      m.off('mousedown', arreter);
      m.off('touchstart', arreter);
    };
  }, [survol, rando.ligne]);

  return (
    <div ref={boite} className="vue3d" role="dialog" aria-modal="true" aria-label="Vue 3D du parcours" tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && surFermer()}>
      <div ref={conteneur} className="scene" />
      {etat && <p className="etat3d" role="status">{etat}</p>}
      <div className="ligne commandes">
        <button type="button" className="btn main" onClick={surFermer}>Fermer</button>
        {!etat && <button type="button" className="btn" onClick={() => setSurvol(!survol)}>{survol ? 'Arrêter le survol' : '▶ Survoler'}</button>}
        {!etat && !loinDeFrance(rando.ligne) && <button type="button" className="btn" aria-pressed={photo} onClick={() => setPhoto(!photo)}>{photo ? 'Voir la carte' : 'Photo aérienne (réseau)'}</button>}
      </div>
    </div>
  );
}
