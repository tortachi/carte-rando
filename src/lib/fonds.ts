// Fonds de carte. L'IGN est le fond par défaut : il autorise la conservation hors ligne.
import type { Position } from '../types';
import { ATTRIBUTION_MONDE, ZOOM_MAX_MONDE } from './planMonde';
import { loinDeFrance } from './territoires';
import { ZOOMS } from './tiles';

export interface Fond {
  url: string;
  attribution: string;
  /** Niveau le plus large disponible ; en dessous, la carte réduit ces images. */
  zoomMin?: number;
  zoomMax: number;
  telechargeable: boolean;
}

export const IGN: Fond = {
  url:
    'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2' +
    '&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}',
  attribution: '© IGN ; Espagne : © Instituto Geográfico Nacional (CC BY 4.0)',
  zoomMax: 18,
  telechargeable: true,
};

const env = import.meta.env;
const perso: Fond | null = env.VITE_TUILES_URL
  ? {
      // Un seul sous-domaine et pas de variante @2x : la clé hors ligne et la politique de sécurité restent justes.
      url: env.VITE_TUILES_URL.replace('{s}', 'a').replace('{r}', ''),
      attribution: env.VITE_TUILES_ATTRIBUTION ?? '',
      zoomMax: Number(env.VITE_TUILES_ZOOM_MAX) || 18,
      // Seulement si les conditions du fournisseur l'autorisent.
      telechargeable: env.VITE_TUILES_HORS_LIGNE === 'oui',
    }
  : null;

export const FOND_EN_LIGNE: Fond = perso ?? IGN;
export const FOND_HORS_LIGNE: Fond = perso?.telechargeable ? perso : IGN;
/** En rando : seulement les niveaux téléchargés, agrandis ou réduits au-delà. Sinon, zoomer viderait la carte. */
export const FOND_MARCHE: Fond = {
  ...FOND_HORS_LIGNE,
  zoomMin: ZOOMS[0]!,
  zoomMax: Math.min(FOND_HORS_LIGNE.zoomMax, ZOOMS.at(-1)!),
};

/** Carte officielle des pentes, à voir par-dessus le fond quand il y a du réseau. */
export const CALQUE_PENTES = {
  url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM_0_16&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
  zoomMax: 16,
};

/** Loin de la France, l'appli dessine la carte elle-même, deux fois plus fine : le dernier niveau de zoom est inutile. */
export function fondPour(fond: Fond, ligne: Position[] | undefined): Fond {
  if (perso || !ligne?.length || !loinDeFrance(ligne)) return fond;
  return fond === FOND_MARCHE ? FOND_MARCHE_MONDE : FOND_MONDE;
}
const FOND_MONDE: Fond = { ...IGN, attribution: ATTRIBUTION_MONDE, zoomMax: ZOOM_MAX_MONDE };
const FOND_MARCHE_MONDE: Fond = { ...FOND_MARCHE, attribution: ATTRIBUTION_MONDE, zoomMax: ZOOM_MAX_MONDE };
