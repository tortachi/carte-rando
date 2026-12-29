// Fiches des itinéraires de MASSIFS, préparées à l'avance (scripts/catalogue.ts) : lisibles sans réseau.
import type { FicheItineraire } from './fiche';

export interface Catalogue {
  faitLe: string;
  annees: [number, number];
  fiches: Record<string, FicheItineraire>;
}

let lu: Promise<Catalogue> | undefined;
/** Chargé seulement quand on en a besoin : il pèse autant que le reste de l'écran. */
export const lireCatalogue = (): Promise<Catalogue> => {
  lu ??= import('../donnees/catalogue.json').then((m) => m.default as unknown as Catalogue);
  lu.catch(() => (lu = undefined));
  return lu;
};
