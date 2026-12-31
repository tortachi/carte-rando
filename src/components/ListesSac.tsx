// Listes de sac : garder les affaires cochées, et les reprendre pour une autre rando.
import { useState } from 'react';
import { useDivers } from '../hooks/useDivers';
import type { ModeleSac } from '../lib/divers';
import type { Randonnee } from '../types';

interface Props {
  rando: Randonnee;
  affaires: { id: string; nom: string }[];
  prets: string[];
  surModifier: (c: Partial<Randonnee>) => void;
}

export default function ListesSac({ rando, affaires, prets, surModifier }: Props) {
  const { divers, changer } = useDivers();
  const [nom, setNom] = useState('');
  const [avis, setAvis] = useState('');
  const modeles = divers?.modelesSac ?? [];
  const garder = async () => {
    const n = nom.trim() || rando.nom.slice(0, 60);
    const modele = { nom: n, affaires: affaires.filter((a) => prets.includes(a.id)).map((a) => a.nom) };
    setAvis((await changer({ modelesSac: [modele, ...modeles.filter((m) => m.nom !== n)] })) ? `Liste « ${n} » gardée.` : 'Enregistrement impossible.');
    setNom('');
  };
  const reprendre = (m: ModeleSac) => {
    const connus = new Set(affaires.map((a) => a.nom));
    const ajouts = m.affaires.filter((a) => !connus.has(a));
    if (ajouts.length) surModifier({ sacPerso: [...(rando.sacPerso ?? []), ...ajouts] });
    setAvis(ajouts.length ? `${ajouts.length} affaire(s) de « ${m.nom} » ajoutée(s), à cocher en remplissant le sac.` : `Tout ce que contient « ${m.nom} » est déjà dans la liste.`);
  };
  return (
    <details className="fiche">
      <summary>Mes listes de sac</summary>
      {modeles.length > 0 && (
        <ul className="liste">{modeles.map((m) => (
          <li key={m.nom} className="ligne"><span>{m.nom} ({m.affaires.length})</span><button type="button" className="btn" onClick={() => reprendre(m)}>Reprendre</button><button type="button" className="btn" aria-label={`Effacer la liste ${m.nom}`} onClick={() => void changer({ modelesSac: modeles.filter((x) => x.nom !== m.nom) })}>✕</button></li>
        ))}</ul>
      )}
      <p className="note">Gardez les affaires cochées pour les reprendre à la prochaine rando.</p>
      <div className="ligne">
        <input type="text" value={nom} maxLength={60} placeholder="Été, 3 jours" aria-label="Nom de la liste" onChange={(e) => setNom(e.target.value)} />
        <button type="button" className="btn" disabled={!prets.length || !divers} onClick={() => void garder()}>Garder ce sac</button>
      </div>
      {avis && <p role="status">{avis}</p>}
    </details>
  );
}
