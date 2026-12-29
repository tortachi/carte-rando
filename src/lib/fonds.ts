// Fonds de carte. L'IGN est le fond par défaut : il autorise la conservation hors ligne.
export interface Fond {
  url: string;
  attribution: string;
  zoomMax: number;
  telechargeable: boolean;
}

export const IGN: Fond = {
  url:
    'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2' +
    '&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}',
  attribution: '© IGN',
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
