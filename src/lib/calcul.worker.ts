// Lecture de la BD TOPO et recherche des échappatoires hors du fil principal : des milliers de sentiers à analyser.
import type { Position } from '../types';
import { lieuxLeLong } from './sources/lieux';
import { sortiesLeLong } from './sources/sorties';

self.onmessage = async ({ data }: MessageEvent<{ tache: 'lieux' | 'sorties'; ligne: Position[] }>) => {
  try {
    self.postMessage({ resultat: await (data.tache === 'lieux' ? lieuxLeLong : sortiesLeLong)(data.ligne) });
  } catch (e) {
    self.postMessage({ erreur: String(e) });
  }
};
