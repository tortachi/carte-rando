// Télécharge les tuiles hors du fil principal. L'enregistrement reste fait par leaflet.offline.
import { demanderTuile } from './demander';

self.onmessage = async ({ data }: MessageEvent<{ id: number; url: string }>) => {
  self.postMessage({ id: data.id, ...(await demanderTuile(data.url)) });
};
