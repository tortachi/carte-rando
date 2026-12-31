// En marche : dernière heure pour faire demi-tour et revenir au départ avant la nuit.
import { useEffect, useState } from 'react';
import { heureDemiTour } from '../lib/marche';
import { fuseauDe } from '../lib/territoires';
import { formaterDuree, formaterHeure } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';

export default function DemiTour({ rando, d, reglages }: { rando: Randonnee; d: number; reglages: Reglages }) {
  const [maintenant, setMaintenant] = useState(Date.now);
  useEffect(() => {
    const m = setInterval(() => setMaintenant(Date.now()), 60_000);
    return () => clearInterval(m);
  }, []);
  const depart = rando.ligne[0]!;
  const retour = heureDemiTour(rando.profil, d, depart, reglages, new Date(maintenant));
  if (!retour) return null;
  return retour.limite.getTime() < maintenant
    ? <p className="alerte">⚠ Revenir au départ par le même chemin finirait de nuit ({formaterDuree(retour.heures)} de marche).</p>
    : <p className="note">Pour revenir au départ avant la nuit : demi-tour d’ici {formaterHeure(retour.limite, fuseauDe(depart))} au plus tard, pauses comprises.</p>;
}
