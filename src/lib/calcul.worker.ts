// Lecture de la BD TOPO et recherche des échappatoires hors du fil principal : des milliers de sentiers à analyser.
import type { Position } from '../types';
import { estivesLeLong } from './sources/estives';
import { lieuxLeLong } from './sources/lieux';
import { sommetsAutour } from './sources/sommets';
import { sortiesLeLong } from './sources/sorties';
import { garesLeLong } from './sources/transports';
import { voirieLeLong } from './sources/voirie';
import { zonesLeLong } from './sources/zones';

const TACHES = { lieux: lieuxLeLong, sorties: sortiesLeLong, zones: zonesLeLong, gares: garesLeLong, sommets: sommetsAutour, estives: estivesLeLong, voirie: voirieLeLong };

self.onmessage = async ({ data }: MessageEvent<{ tache: keyof typeof TACHES; ligne: Position[] }>) => {
  try {
    self.postMessage({ resultat: await TACHES[data.tache](data.ligne) });
  } catch (e) {
    self.postMessage({ erreur: String(e) });
  }
};
