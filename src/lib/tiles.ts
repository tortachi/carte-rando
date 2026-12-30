// Quelles tuiles garder pour un parcours, et comment les télécharger par lots.
import { getTileUrl } from 'leaflet.offline';
import type { Position, Tuile } from '../types';
import { demanderTuile } from './demander';
import { echantillonner } from './geo';

export const ZOOMS = [9, 10, 11, 12, 13, 14, 15, 16, 17];
export const MAX_TUILES = 12_000;
/** Poids moyen d'une tuile Plan IGN en montagne : 32 ko mesurés sur 286 tuiles en Vanoise, arrondi au-dessus. */
export const OCTETS_PAR_TUILE = 35_000;

/** Couloir large aux petites échelles, étroit au niveau le plus détaillé. */
export const margePour = (z: number): number => (z <= 11 ? 6000 : z <= 13 ? 2000 : z <= 16 ? 600 : 200);

export function tuileDe([lon, lat]: Position, z: number): Tuile {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  return { x, y, z };
}

export function tuilesCouloir(ligne: Position[], zooms = ZOOMS, marge: (z: number) => number = margePour): Tuile[] {
  const vues = new Map<string, Tuile>();
  for (const z of zooms) {
    const m = marge(z);
    for (const [lon, lat] of echantillonner(ligne, Math.max(50, m / 2))) {
      const dLat = m / 111_320;
      const dLon = dLat / Math.cos((lat * Math.PI) / 180);
      const a = tuileDe([lon - dLon, lat + dLat], z);
      const b = tuileDe([lon + dLon, lat - dLat], z);
      for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) vues.set(`${z}/${x}/${y}`, { x, y, z });
    }
  }
  return [...vues.values()];
}

/** Clé de stockage : la même que celle que calcule la couche hors ligne de Leaflet. */
export const cleTuile = (gabarit: string, t: Tuile): string => getTileUrl(gabarit, { ...t, s: 'a' });

export type Reponse = { statut: 'ok'; blob: Blob } | { statut: 'absente' } | { statut: 'erreur' };

export interface Bilan {
  faites: number;
  echecs: number;
  absentes: number;
  plein: boolean;
}

interface Options {
  gabarit: string;
  obtenir: (url: string) => Promise<Reponse>;
  presente: (cle: string) => Promise<boolean>;
  enregistrer: (t: Tuile, cle: string, blob: Blob) => Promise<unknown>;
  /** Rend la place réservée, dès la première image refusée. */
  surPlein?: () => Promise<void>;
  progres?: (faites: number, total: number) => void;
  signal?: AbortSignal;
  parallele?: number;
}

/** Image transparente d'un pixel, pour les endroits où le fournisseur n'a rien. */
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const tuileVide = (): Blob => new Blob([Uint8Array.from(atob(PIXEL), (c) => c.charCodeAt(0))], { type: 'image/png' });

export async function telecharger(tuiles: Tuile[], o: Options): Promise<Bilan> {
  const bilan: Bilan = { faites: 0, echecs: 0, absentes: 0, plein: false };
  const file = tuiles[Symbol.iterator]();
  /**
   * Une image à la fois, et plus aucune après un échec : sur un téléphone plein, des écritures simultanées prennent les
   * derniers octets, et la base entière se ferme. Chrome répond alors « DataError », pas « QuotaExceededError ».
   */
  let tour: Promise<boolean> = Promise.resolve(true);
  const garder = (t: Tuile, cle: string, blob: Blob): Promise<boolean> =>
    (tour = tour.then(async (suite) => {
      if (!suite) return false;
      try {
        await o.enregistrer(t, cle, blob);
        return true;
      } catch {
        bilan.plein = true;
        // Tout de suite : le téléphone lui-même grignote les derniers octets.
        await o.surPlein?.().catch(() => {});
        return false;
      }
    }));
  const ouvrier = async () => {
    for (const t of file) {
      if (o.signal?.aborted || bilan.plein) return;
      const cle = cleTuile(o.gabarit, t);
      try {
        if (!(await o.presente(cle))) {
          const r = await o.obtenir(cle);
          if (r.statut === 'erreur') {
            bilan.echecs++;
            continue;
          }
          if (r.statut === 'absente') bilan.absentes++;
          if (!(await garder(t, cle, r.statut === 'ok' ? r.blob : tuileVide()))) return;
        }
        bilan.faites++; // à part : « ?.() » n'évalue pas ses arguments si la fonction manque
        o.progres?.(bilan.faites, tuiles.length);
      } catch {
        bilan.echecs++;
      }
    }
  };
  await Promise.all(Array.from({ length: o.parallele ?? 6 }, ouvrier));
  return bilan;
}

/** Plusieurs Web Workers qui se partagent les requêtes. */
export function creerPool(taille = 3): { obtenir: (url: string) => Promise<Reponse>; fermer: () => void } {
  const attentes = new Map<number, { url: string; repondre: (r: Reponse) => void }>();
  let ferme = false;
  // Après une mise à jour de l'appli, le fichier du worker peut ne plus exister : la page prend le relais.
  let enPanne = false;
  const workers = Array.from({ length: taille }, () => {
    const w = new Worker(new URL('./tiles.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<Reponse & { id: number }>) => {
      attentes.get(data.id)?.repondre(data);
      attentes.delete(data.id);
    };
    w.onerror = () => {
      enPanne = true;
      for (const { url, repondre } of attentes.values()) void demanderTuile(url).then(repondre);
      attentes.clear();
    };
    return w;
  });
  let suivant = 0;
  return {
    obtenir: (url) => {
      if (ferme) return Promise.resolve({ statut: 'erreur' });
      if (enPanne) return demanderTuile(url);
      return new Promise((repondre) => {
        const id = suivant++;
        attentes.set(id, { url, repondre });
        workers[id % workers.length]!.postMessage({ id, url });
      });
    },
    // Les requêtes en cours sont rendues tout de suite : « Arrêter » ne doit pas attendre le réseau.
    fermer: () => {
      ferme = true;
      workers.forEach((w) => w.terminate());
      for (const { repondre } of attentes.values()) repondre({ statut: 'erreur' });
      attentes.clear();
    },
  };
}
