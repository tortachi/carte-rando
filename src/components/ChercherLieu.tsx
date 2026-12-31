// Champ « aller à » : un nom de lieu, ou des coordonnées collées. Les lieux de la rando se trouvent aussi sans réseau.
import { useState, type FormEvent } from 'react';
import { direCoordonnees, lireCoordonnees } from '../lib/coordonnees';
import { noter } from '../lib/erreurs';
import { chercherLieu, type Toponyme } from '../lib/sources/toponymes';
import type { Position } from '../types';

interface Props {
  surChoix: (p: Position, nom: string) => void;
  /** Lieux déjà sur le téléphone, montrés d'abord. */
  connus?: Toponyme[];
}

/** « etoile » trouve « l’Étoile ». */
const sansAccents = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').replaceAll('’', '\'').toLowerCase().trim();

export default function ChercherLieu({ surChoix, connus = [] }: Props) {
  const [texte, setTexte] = useState('');
  const [lieux, setLieux] = useState<Toponyme[] | null>(null);
  const [panne, setPanne] = useState(false);
  const chercher = (e: FormEvent) => {
    e.preventDefault();
    if (!texte.trim()) return;
    setPanne(false);
    const point = lireCoordonnees(texte);
    if (point) {
      setLieux(null);
      return surChoix(point, direCoordonnees(point));
    }
    const mot = sansAccents(texte);
    const ici = connus.filter((l) => sansAccents(l.nom).includes(mot)).slice(0, 5);
    setLieux(ici.length ? ici : null);
    void chercherLieu(texte).then((trouves) => setLieux([...ici, ...trouves.filter((t) => !ici.some((l) => l.nom === t.nom))]), (erreur) => {
      noter('recherche de lieu', erreur);
      setPanne(true);
    });
  };
  return (
    <>
      <form className="ligne" role="search" onSubmit={chercher}>
        <input type="search" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Col, village, 45.4, 6.8…" aria-label="Aller à un lieu" />
        <button className="btn">Aller</button>
      </form>
      {panne && <p className="alerte" role="status">{navigator.onLine ? 'La recherche de lieu n’a pas répondu.' : 'Pas de réseau : seuls les lieux de votre rando et les coordonnées se trouvent.'}</p>}
      {lieux && (
        <ul className="liste">
          {lieux.length === 0 && <li className="note">Aucun lieu de ce nom en France.</li>}
          {lieux.map((l) => (
            <li key={`${l.nom}-${l.position.join()}`}>
              <button type="button" className="choix" onClick={() => { surChoix(l.position, l.nom); setLieux(null); }}><strong>{l.nom}</strong><small>{l.detail}</small></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
