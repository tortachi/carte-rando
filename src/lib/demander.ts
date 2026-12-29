// Demande d'une image de carte. Utilisé par les workers et, s'ils ne se chargent pas, par la page.
import { relaisEspagnol } from './espagne';
import type { Reponse } from './tiles';

export async function demanderTuile(url: string): Promise<Reponse> {
  try {
    const demander = () => fetch(url, { signal: AbortSignal.timeout(30_000) });
    let r = await demander();
    // Une tuile « absente » est gardée comme un trou définitif : on le confirme avant de le croire.
    if (r.status === 400 || r.status === 404) {
      await new Promise((suite) => setTimeout(suite, 1000));
      r = await demander();
    }
    if (r.status === 400 || r.status === 404) {
      const relais = relaisEspagnol(url);
      return relais ? await demanderTuile(relais) : { statut: 'absente' };
    }
    // Un message d'erreur ou une page de portail Wi-Fi peut répondre « 200 » : ce n'est pas une carte.
    if (r.ok && r.headers.get('content-type')?.startsWith('image/')) return { statut: 'ok', blob: await r.blob() };
  } catch {
    // Réseau coupé ou délai dépassé : la tuile sera redemandée au prochain essai.
  }
  return { statut: 'erreur' };
}
