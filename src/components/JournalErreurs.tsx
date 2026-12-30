// Copie du journal des erreurs, pour décrire une panne. Rien ne s'affiche tant qu'il est vide.
import { useState } from 'react';
import { lireErreurs, texteErreurs } from '../lib/erreurs';

export default function JournalErreurs() {
  const [nombre] = useState(() => lireErreurs().length);
  const [etat, setEtat] = useState('');
  if (!nombre) return null;
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(texteErreurs());
      setEtat('Copié.');
    } catch {
      setEtat(texteErreurs()); // presse-papiers refusé : au moins le montrer
    }
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => void copier()}>Copier le journal d’erreurs ({nombre})</button>
      {etat && <p role="status" className="note journal-erreurs">{etat}</p>}
    </>
  );
}
