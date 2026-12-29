// Télécharge les tuiles hors du fil principal. L'enregistrement reste fait par leaflet.offline.
import type { Reponse } from './tiles';

self.onmessage = async ({ data }: MessageEvent<{ id: number; url: string }>) => {
  let reponse: Reponse = { statut: 'erreur' };
  try {
    const demander = () => fetch(data.url, { signal: AbortSignal.timeout(30_000) });
    let r = await demander();
    // Une tuile « absente » est gardée comme un trou définitif : on le confirme avant de le croire.
    if (r.status === 400 || r.status === 404) {
      await new Promise((suite) => setTimeout(suite, 1000));
      r = await demander();
    }
    if (r.ok) reponse = { statut: 'ok', blob: await r.blob() };
    else if (r.status === 400 || r.status === 404) reponse = { statut: 'absente' };
  } catch {
    // Réseau coupé ou délai dépassé : la tuile sera redemandée au prochain essai.
  }
  self.postMessage({ id: data.id, ...reponse });
};
