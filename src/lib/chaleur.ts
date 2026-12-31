// Chaleur : heure de départ conseillée pour marcher surtout à la fraîche.
export const CHAUD = 27;
/** Heure de départ (HH) pour marcher surtout avant la chaleur ; null si elle ne gêne pas. */
export function departAuFrais(tmax: number | null, heures: number, depart: number, lever: number): number | null {
  if (tmax === null || tmax < CHAUD) return null;
  // Arriver vers 13 h, pauses comprises, sans partir plus d'une demi-heure avant le jour.
  const conseil = Math.max(Math.ceil((lever - 0.5) * 2) / 2, Math.floor((13 - heures * 1.25) * 2) / 2);
  return conseil <= depart - 0.5 ? conseil : null;
}
