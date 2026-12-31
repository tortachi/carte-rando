// Bouton qui montre toutes les randos de la liste sur la carte.
import { useEffect, useRef, useState } from 'react';
import { lireEnsemble, type Vue } from '../lib/ensemble';
import { noter } from '../lib/erreurs';
import type { Randonnee } from '../types';
import Icone from './Icone';

interface Props {
  randos: Randonnee[];
  ensemble: Vue[] | null;
  surEnsemble: (v: Vue[] | null) => void;
}

export default function ToutesSurCarte({ randos, ensemble, surEnsemble }: Props) {
  const [demande, setDemande] = useState(ensemble !== null);
  const [echec, setEchec] = useState(false);
  const montrer = useRef(surEnsemble);
  montrer.current = surEnsemble;
  useEffect(() => {
    if (!demande) return;
    let abandonne = false;
    setEchec(false);
    lireEnsemble(randos).then((v) => !abandonne && montrer.current(v), (e) => {
      noter('randos sur la carte', e);
      if (abandonne) return;
      setEchec(true);
      setDemande(false);
    });
    return () => {
      abandonne = true;
    };
  }, [demande, randos]);

  const basculer = () => {
    if (demande) surEnsemble(null);
    setDemande(!demande);
  };
  return (
    <div>
      <button type="button" className="btn" aria-pressed={demande} onClick={basculer}><Icone nom="carte" />Voir sur la carte</button>
      {echec && <p className="alerte" role="status">Randos illisibles pour le moment. Réessayez.</p>}
      {demande && ensemble && <p className="note">En vert plein, ce que vous avez marché ; en gris pointillé, les parcours préparés. Touchez un tracé pour l’ouvrir.</p>}
    </div>
  );
}
