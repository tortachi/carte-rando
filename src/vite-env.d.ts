/// <reference types="vite/client" />

declare const __VERSION_APPLI__: string;

interface ImportMetaEnv {
  readonly VITE_TUILES_URL?: string;
  readonly VITE_TUILES_ATTRIBUTION?: string;
  readonly VITE_TUILES_ZOOM_MAX?: string;
  readonly VITE_TUILES_HORS_LIGNE?: string;
}
