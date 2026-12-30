// Tient la réserve de place dans un fichier ouvert : le vider rend la place aussitôt, sans rien écrire ailleurs.
interface Fichier {
  write: (octets: Uint8Array, options: { at: number }) => number;
  truncate: (taille: number) => void;
  flush: () => void;
  close: () => void;
}
const MORCEAU = new Uint8Array(1e6);
let fichier: Fichier | null = null;

async function garder(nom: string, taille: number): Promise<void> {
  const dossier = await navigator.storage.getDirectory();
  const entree = (await dossier.getFileHandle(nom, { create: true })) as unknown as { createSyncAccessHandle: () => Promise<Fichier> };
  fichier = await entree.createSyncAccessHandle();
  for (let at = 0; at < taille; at += MORCEAU.length) if (fichier.write(MORCEAU, { at }) < MORCEAU.length) throw new Error('plein');
  fichier.flush();
}

function rendre(): void {
  fichier?.truncate(0);
  fichier?.close();
  fichier = null;
}

self.onmessage = async ({ data }: MessageEvent<{ nom: string; taille: number } | 'rendre'>) => {
  try {
    if (data === 'rendre') rendre();
    else await garder(data.nom, data.taille);
    self.postMessage('ok');
  } catch {
    rendre();
    self.postMessage('echec');
  }
};
