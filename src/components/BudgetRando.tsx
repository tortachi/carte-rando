// Budget de la rando : nuits réservées, autres frais, et part de chacun.
import { useState, type FormEvent } from 'react';
import { budget, euros } from '../lib/perso';
import type { Perso, Randonnee } from '../types';

export default function BudgetRando({ rando, nuits, surPerso }: { rando: Randonnee; nuits: number; surPerso: (p: Perso) => void }) {
  const [nom, setNom] = useState('');
  const [prix, setPrix] = useState('');
  const { perso } = rando;
  const b = budget(nuits, perso);
  const frais = perso?.frais ?? [];
  const personnes = perso?.personnes ?? 1;
  const ajouter = (e: FormEvent) => {
    e.preventDefault();
    const p = Number(prix.replace(',', '.'));
    if (!nom.trim() || !(p > 0 && p <= 100_000)) return;
    surPerso({ ...perso, frais: [...frais, { nom: nom.trim(), prix: Math.round(p * 100) / 100 }].slice(0, 100) });
    setNom('');
    setPrix('');
  };
  return (
    <>
      <label>Personnes<input type="number" min="1" max="30" inputMode="numeric" value={personnes} onChange={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= 30) surPerso({ ...perso, personnes: n }); }} /></label>
      <ul className="liste">
        <li>Nuits (d’après vos réservations) : {euros(b.nuits)}</li>
        {frais.map((f, i) => (
          <li key={`${f.nom}-${i}`} className="ligne"><span>{f.nom} : {euros(f.prix)}</span><button type="button" className="btn" aria-label={`Retirer ${f.nom}`} onClick={() => surPerso({ ...perso, frais: frais.filter((_, j) => j !== i) })}>✕</button></li>
        ))}
      </ul>
      <form className="ligne" onSubmit={ajouter}>
        <input type="text" value={nom} maxLength={60} required placeholder="Train, courses…" aria-label="Dépense" onChange={(e) => setNom(e.target.value)} />
        <input type="text" value={prix} maxLength={9} required inputMode="decimal" size={7} placeholder="Prix (€)" aria-label="Prix en euros" pattern="\d+([.,]\d{1,2})?" onChange={(e) => setPrix(e.target.value)} />
        <button className="btn">Ajouter</button>
      </form>
      <p><strong>Total : {euros(b.total)}</strong>{personnes > 1 && `, soit ${euros(b.parPersonne)} par personne`}</p>
      <p className="note">Mettez les prix pour tout le groupe. Ils restent sur ce téléphone et dans la sauvegarde.</p>
    </>
  );
}
