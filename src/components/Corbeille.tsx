// Randos retirées : à reprendre pendant un mois.
import { useCallback, useEffect, useState } from 'react';
import { effacerDeLaCorbeille, JOURS_CORBEILLE, lireCorbeille, sortirDeLaCorbeille, type Retiree } from '../lib/db';
import { noter } from '../lib/erreurs';
import type { Randonnee } from '../types';

const JOUR_MS = 86_400_000;
/** Juste après avoir retiré une rando, « Annuler » s'offre sans rien ouvrir. */
const TOUT_JUSTE_MS = 60_000;

export default function Corbeille({ randos, surChangement }: { randos: Randonnee[]; surChangement: () => Promise<void> }) {
  const [retirees, setRetirees] = useState<Retiree[]>([]);
  const [echec, setEchec] = useState(false);
  const relire = useCallback(() => lireCorbeille().then(setRetirees), []);
  useEffect(() => {
    void relire().catch((e) => noter('corbeille', e));
  }, [relire, randos]);

  const faire = async (action: (id: string) => Promise<void>, { rando }: Retiree) => {
    try {
      setEchec(false);
      await action(rando.id);
      await surChangement();
      await relire();
    } catch (e) {
      noter('corbeille', e);
      setEchec(true);
    }
  };
  const derniere = retirees[0];
  if (!derniere) return null;
  return (
    <>
      {Date.now() - derniere.retireeLe < TOUT_JUSTE_MS && (
        <p role="status">« {derniere.rando.nom} » est dans la corbeille. <button type="button" className="btn" onClick={() => void faire(sortirDeLaCorbeille, derniere)}>Annuler</button></p>
      )}
      {echec && <p className="alerte" role="status">Impossible pour le moment. Réessayez.</p>}
      <details className="corbeille">
        <summary>Corbeille ({retirees.length})</summary>
        <ul className="liste">
          {retirees.map((r) => (
            <li key={r.rando.id}>
              <strong>{r.rando.nom}</strong>
              <small className="note"> effacée dans {Math.max(1, Math.ceil(JOURS_CORBEILLE - (Date.now() - r.retireeLe) / JOUR_MS))} jours</small>
              <div className="ligne">
                <button type="button" className="btn" onClick={() => void faire(sortirDeLaCorbeille, r)}>Reprendre</button>
                <button type="button" className="btn" onClick={() => confirm(`Effacer « ${r.rando.nom} », sa trace et ses photos pour toujours ?`) && void faire(effacerDeLaCorbeille, r)}>Effacer pour de bon</button>
              </div>
            </li>
          ))}
        </ul>
        <p className="note">Trace marchée et photos sont gardées ; les cartes sont à retélécharger. La corbeille n’entre pas dans la sauvegarde.</p>
      </details>
    </>
  );
}
