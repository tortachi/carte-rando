// Ce que la carte montre : un fond au choix et des calques à cocher. Choix gardé sur le téléphone.
import type { Transport } from '../types';
import type { Fond } from './fonds';

export type FondId = 'plan' | 'photos' | 'rando' | 'topo' | 'espagne' | 'ancienne';
export type CalqueId = 'marche' | 'sentiers' | 'relief' | 'pentesIgn' | 'refuges' | 'commerces' | 'transports' | 'eau' | 'vue' | 'nature' | 'patrimoine' | 'passage' | 'sorties' | 'pentes' | 'delicats' | 'zones' | 'photos' | 'reperes';

export interface ChoixCalques {
  fond: FondId;
  actifs: Record<CalqueId, boolean>;
}

const ign = (couche: string, format: string, matrice = 'PM') =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${couche}&STYLE=normal&TILEMATRIXSET=${matrice}&FORMAT=image/${format}&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}`;

/** Fonds qui demandent du réseau ; « plan » est celui de l'appli, gardé hors ligne. */
export const FONDS_EN_LIGNE: Record<Exclude<FondId, 'plan'>, Omit<Fond, 'telechargeable'>> = {
  photos: { url: ign('ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg'), attribution: '© IGN', zoomMax: 19 },
  // Payé par des dons : son règlement interdit le téléchargement en masse et le préchargement, https://openmaps.fr/tile-usage-policy.html
  rando: { url: 'https://tile.openmaps.fr/openhikingmap/{z}/{x}/{y}.png', attribution: '© OpenStreetMap · © <a href="https://openmaps.fr/donate" target="_blank" rel="noopener noreferrer">OpenHikingMap (dons)</a>', zoomMax: 18 },
  topo: { url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap, SRTM · © OpenTopoMap (CC BY-SA)', zoomMax: 17 },
  espagne: { url: 'https://www.ign.es/wmts/mapa-raster?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=MTN&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible&FORMAT=image/jpeg&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}', attribution: '© Instituto Geográfico Nacional (CC BY 4.0)', zoomMax: 18 },
  ancienne: { url: ign('GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', 'jpeg', 'PM_3_15'), attribution: '© IGN, carte de 1950', zoomMin: 3, zoomMax: 15 },
};

export const NOMS_FONDS: Record<FondId, { nom: string; detail: string }> = {
  plan: { nom: 'Plan IGN', detail: 'OpenStreetMap à l’étranger ; hors ligne une fois téléchargé' },
  photos: { nom: 'Photos aériennes', detail: 'IGN, France' },
  rando: { nom: 'OpenHikingMap', detail: 'sentiers balisés et refuges, monde entier' },
  topo: { nom: 'OpenTopoMap', detail: 'monde entier' },
  espagne: { nom: 'IGN espagnol', detail: 'Espagne, Andorre' },
  ancienne: { nom: 'Carte de 1950', detail: 'IGN, France' },
};

export const SIGNES_TRANSPORT: Record<Transport['type'], string> = { train: '🚆', car: '🚌', bateau: '⛴️' };

export const SENTIERS = { url: 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', attribution: 'Sentiers © Waymarked Trails, OpenStreetMap', zoomMax: 18 };

export const CALQUES_PAR_DEFAUT: ChoixCalques = {
  fond: 'plan',
  actifs: { marche: true, sentiers: false, relief: false, pentesIgn: false, refuges: true, commerces: true, transports: true, eau: true, vue: true, nature: true, patrimoine: true, passage: true, sorties: true, pentes: true, delicats: true, zones: true, photos: true, reperes: true },
};

/** Relit le choix gardé : un calque ajouté depuis, ou un fond disparu, prend sa valeur d'origine. */
export function lireChoix(v: unknown): ChoixCalques {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Partial<ChoixCalques>;
  const actifs = { ...CALQUES_PAR_DEFAUT.actifs };
  for (const cle of Object.keys(actifs) as CalqueId[]) if (typeof o.actifs?.[cle] === 'boolean') actifs[cle] = o.actifs[cle];
  return { fond: o.fond !== undefined && o.fond in NOMS_FONDS ? o.fond : 'plan', actifs };
}
