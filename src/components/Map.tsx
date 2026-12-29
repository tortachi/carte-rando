// Carte Leaflet dont les tuiles sont lues d'abord dans IndexedDB (leaflet.offline).
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { tileLayerOffline } from 'leaflet.offline';
import 'leaflet/dist/leaflet.css';
import type { Fond } from '../lib/fonds';
import type { Releve } from '../lib/gps';
import type { PoiSurTrace, Position } from '../types';

interface Props {
  fond: Fond;
  morceaux: Position[][];
  pois: PoiSurTrace[];
  releve: Releve | null;
  suivre: boolean;
  /** L'utilisateur a déplacé la carte : le recentrage automatique doit s'arrêter. */
  surDeplacement: () => void;
  surAppui?: ((p: Position) => void) | undefined;
}

const latlng = ([lon, lat]: Position): L.LatLngTuple => [lat, lon];

function bulle(p: PoiSurTrace): HTMLElement {
  const boite = document.createElement('div');
  const titre = document.createElement('strong');
  titre.textContent = p.nom;
  const detail = document.createElement('div');
  detail.textContent = p.detail;
  boite.append(titre, detail);
  if (p.lien) {
    const lien = Object.assign(document.createElement('a'), { href: p.lien, target: '_blank', rel: 'noopener' });
    lien.textContent = 'Fiche refuges.info';
    boite.append(lien);
  }
  return boite;
}

export default function Carte({ fond, morceaux, pois, releve, suivre, surDeplacement, surAppui }: Props) {
  const conteneur = useRef<HTMLDivElement>(null);
  const carte = useRef<L.Map | null>(null);
  const calques = useRef({ trace: L.layerGroup(), pois: L.layerGroup(), position: L.layerGroup() });
  const actions = useRef({ surDeplacement, surAppui });
  actions.current = { surDeplacement, surAppui };

  useEffect(() => {
    const m = L.map(conteneur.current!, { zoomControl: false }).setView([45.6, 3.5], 6);
    L.control.zoom({ position: 'topright' }).addTo(m);
    Object.values(calques.current).forEach((c) => c.addTo(m));
    m.on('dragstart', () => actions.current.surDeplacement());
    m.on('click', (e: L.LeafletMouseEvent) => actions.current.surAppui?.([e.latlng.lng, e.latlng.lat]));
    carte.current = m;
    const taille = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => m.invalidateSize());
    taille?.observe(conteneur.current!);
    return () => {
      taille?.disconnect();
      m.remove();
      carte.current = null;
    };
  }, []);

  useEffect(() => {
    const couche = tileLayerOffline(fond.url, {
      attribution: fond.attribution,
      maxZoom: 19,
      maxNativeZoom: fond.zoomMax,
      ...(fond.zoomMin ? { minNativeZoom: fond.zoomMin, minZoom: fond.zoomMin - 2 } : {}),
      crossOrigin: true,
    });
    // leaflet.offline crée une adresse « blob: » par tuile lue en mémoire : la libérer évite la fuite.
    couche.on('tileunload', (e: L.TileEvent) => {
      const src = (e.tile as HTMLImageElement).src;
      if (src.startsWith('blob:')) URL.revokeObjectURL(src);
    });
    couche.addTo(carte.current!);
    return () => {
      couche.remove();
    };
  }, [fond]);

  useEffect(() => {
    const groupe = calques.current.trace.clearLayers();
    for (const m of morceaux) {
      L.polyline(m.map(latlng), { color: '#fff', weight: 8, opacity: 0.9 }).addTo(groupe);
      L.polyline(m.map(latlng), { color: '#b4235a', weight: 4 }).addTo(groupe);
    }
    const tous = morceaux.flat();
    if (tous.length) carte.current!.fitBounds(L.latLngBounds(tous.map(latlng)), { padding: [30, 30] });
  }, [morceaux]);

  useEffect(() => {
    const groupe = calques.current.pois.clearLayers();
    for (const p of pois) {
      L.circleMarker(latlng(p.position), {
        radius: p.type === 'eau' ? 6 : 8,
        color: '#fff',
        weight: 2,
        fillColor: p.type === 'eau' ? '#1668d9' : '#1f5c45',
        fillOpacity: 1,
      })
        .bindPopup(bulle(p))
        .addTo(groupe);
    }
  }, [pois]);

  const centre = useRef(false);
  useEffect(() => {
    const groupe = calques.current.position.clearLayers();
    if (!releve) {
      centre.current = false;
      return;
    }
    const ici = latlng(releve.position);
    L.circle(ici, { radius: releve.precision, weight: 1, color: '#1668d9', fillOpacity: 0.1 }).addTo(groupe);
    L.circleMarker(ici, { radius: 9, color: '#fff', weight: 3, fillColor: '#e8590c', fillOpacity: 1 }).addTo(groupe);
    if (!suivre) return;
    // On s'approche une fois, au premier relevé ; ensuite le zoom choisi à la main est respecté.
    const zoom = carte.current!.getZoom();
    carte.current!.setView(ici, centre.current ? zoom : Math.max(zoom, 16));
    centre.current = true;
  }, [releve, suivre]);

  return <div ref={conteneur} className="carte" role="region" aria-label="Carte du parcours" />;
}
