// Comparer deux randos enregistrées : un tableau, et les deux tracés sur la carte.
import Icone from './Icone';
import { useEffect, useMemo, useState } from 'react';
import { comparer, partCommune } from '../lib/comparer';
import type { Randonnee, Reglages } from '../types';

interface Props {
  randos: Randonnee[];
  reglages: Reglages;
  /** Montre les deux tracés sur la carte ; null pour les retirer. */
  surComparer: (r: [Randonnee, Randonnee] | null) => void;
}

function Tableau({ a, b, reglages, surComparer }: { a: Randonnee; b: Randonnee } & Omit<Props, 'randos'>) {
  const lignes = useMemo(() => comparer(a, b, reglages), [a, b, reglages]);
  const commun = useMemo(() => partCommune(a, b), [a, b]);
  useEffect(() => {
    surComparer([a, b]);
    return () => surComparer(null);
  }, [a, b, surComparer]);
  const manque = lignes.some((l) => l.textes.includes('pas encore lu'));
  return (
    <>
      <p>{commun > 0.02 ? `${Math.round(commun * 100)} % de la première suit le même chemin que la seconde.` : 'Aucun chemin en commun.'}</p>
      <table className="comparaison">
        <thead><tr><td /><th scope="col"><i className="trait" /> {a.nom}</th><th scope="col"><i className="trait second" /> {b.nom}</th></tr></thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.titre}>
              <th scope="row">{l.titre}</th>
              {l.textes.map((t, i) => <td key={i} className={t === 'pas encore lu' ? 'note' : undefined}>{l.mieux === i ? <strong>{t} <span role="img" aria-label="plus facile">✓</span></strong> : t}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {manque && <p className="alerte">« Pas encore lu » : ouvrez cette rando avec du réseau, ses données se chargent toutes seules.</p>}
      <p className="note">✓ : plus facile sur ce point, d’après ce que l’appli connaît. Une source ou une épicerie peut manquer, ou être fermée.</p>
    </>
  );
}

export default function Comparer({ randos, reglages, surComparer }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [choix, setChoix] = useState<[string, string]>(['', '']);
  if (randos.length < 2) return null;
  // Par défaut, la dernière créée et celle dont elle est la variante, sinon la précédente.
  const recentes = [...randos].sort((x, y) => y.creeLe - x.creeLe);
  const cle = (r: Randonnee) => r.nom.replace(/ \([^)]*\)/g, '');
  const parDefaut = [recentes[0]!, recentes.slice(1).find((r) => cle(r) === cle(recentes[0]!)) ?? recentes[1]!];
  const [a, b] = choix.map((id, i) => randos.find((r) => r.id === id) ?? parDefaut[i]!) as [Randonnee, Randonnee];
  return (
    <details className="fiche" onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary><Icone nom="comparer" />Comparer deux randos</summary>
      {ouvert && (
        <>
          {(['Première', 'Seconde'] as const).map((titre, i) => (
            <label key={titre} className="bloc">{titre}
              <select value={[a, b][i]!.id} onChange={(e) => setChoix(i === 0 ? [e.target.value, b.id] : [a.id, e.target.value])}>
                {recentes.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}
              </select>
            </label>
          ))}
          {a.id === b.id ? <p className="alerte">Choisissez deux randos différentes.</p> : <Tableau a={a} b={b} reglages={reglages} surComparer={surComparer} />}
        </>
      )}
    </details>
  );
}
