// Place occupée exprès pendant un téléchargement, puis rendue. Sans elle, les cartes rempliraient le téléphone jusqu'au
// dernier octet : la base entière se fermerait, et même les randos ne s'ouvriraient plus.
import { auPlus } from './http';

const NOM = 'reserve';
const OCTETS = 20e6;
/** Un worker qui ne répond pas ne doit pas bloquer le téléchargement, ni l'écran avec lui. */
const DELAI_MS = 10_000;

export interface Reserve {
  /** Faux si le téléphone n'a déjà plus cette place ; vrai aussi quand il ne sait pas réserver. */
  tenue: boolean;
  rendre: () => Promise<void>;
}

export async function garderReserve(): Promise<Reserve> {
  if (typeof Worker === 'undefined' || !('storage' in navigator) || !navigator.storage.getDirectory) return { tenue: true, rendre: async () => {} };
  const ouvrier = new Worker(new URL('./reserve.worker.ts', import.meta.url), { type: 'module' });
  const demander = (message: unknown) =>
    auPlus(DELAI_MS, new Promise<string>((suite) => {
      ouvrier.onmessage = ({ data }: MessageEvent<string>) => suite(data);
      ouvrier.onerror = () => suite('absent');
      ouvrier.postMessage(message);
    }), 'absent');
  const reponse = await demander({ nom: NOM, taille: OCTETS });
  let rendue: Promise<void> | undefined;
  return {
    tenue: reponse !== 'echec',
    rendre: () => (rendue ??= (async () => {
      if (reponse !== 'absent') await demander('rendre');
      ouvrier.terminate();
      await viderReserve();
    })()),
  };
}

/** Une réserve laissée par un téléchargement coupé net. */
export async function viderReserve(): Promise<void> {
  try {
    await (await navigator.storage.getDirectory()).removeEntry(NOM);
  } catch {
    // Rien à rendre, ou navigateur sans ce stockage.
  }
}
