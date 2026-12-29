// Demande d'une image de carte. Utilisé par les workers et, s'ils ne se chargent pas, par la page.
import { lireAdressePlan, relaisEspagnol } from './espagne';
import { dessinerTuile } from './planMonde';
import { ignPossible } from './territoires';
import type { Reponse } from './tiles';

/** Image dessinée par l'appli à la place d'une image du Plan IGN ; null pour toute autre adresse. */
export async function dessinerPour(url: string): Promise<Blob | null> {
  const t = lireAdressePlan(url);
  return t && dessinerTuile(t.z, t.x, t.y);
}

/** L'IGN n'a rien ici, et son voisin espagnol non plus : inutile de les déranger. */
const horsPortee = (url: string): boolean => {
  const t = lireAdressePlan(url);
  return t !== null && t.z >= 7 && !ignPossible(t.centre) && !relaisEspagnol(url);
};

export async function demanderTuile(url: string): Promise<Reponse> {
  try {
    if (horsPortee(url)) return { statut: 'ok', blob: (await dessinerPour(url))! };
    const demander = () => fetch(url, { signal: AbortSignal.timeout(30_000) });
    let r = await demander();
    // Une tuile « absente » est gardée comme un trou définitif : on le confirme avant de le croire.
    if (r.status === 400 || r.status === 404) {
      await new Promise((suite) => setTimeout(suite, 1000));
      r = await demander();
    }
    if (r.status === 400 || r.status === 404) {
      const relais = relaisEspagnol(url);
      const autre = relais ? await demanderTuile(relais) : null;
      if (autre && autre.statut !== 'absente') return autre;
      const blob = await dessinerPour(url);
      return blob ? { statut: 'ok', blob } : { statut: 'absente' };
    }
    // Un message d'erreur ou une page de portail Wi-Fi peut répondre « 200 » : ce n'est pas une carte.
    if (r.ok && r.headers.get('content-type')?.startsWith('image/')) return { statut: 'ok', blob: await r.blob() };
  } catch {
    // Réseau coupé ou délai dépassé : la tuile sera redemandée au prochain essai.
  }
  return { statut: 'erreur' };
}
