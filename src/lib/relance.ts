// Après une panne d'affichage : relancer l'appli sur la liste des randos, sans rouvrir celle qui a planté.
const CLE = 'carte-rando-sans-rando';

export function demanderSansRando(): void {
  try {
    sessionStorage.setItem(CLE, '1');
  } catch {
    // Stockage refusé : la relance sera ordinaire.
  }
}

/** Vrai une seule fois après la demande. */
export function sansRando(): boolean {
  try {
    const demande = sessionStorage.getItem(CLE) !== null;
    sessionStorage.removeItem(CLE);
    return demande;
  } catch {
    return false;
  }
}
