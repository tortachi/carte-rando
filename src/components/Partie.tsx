// Partie repliable d'un écran : son résumé suffit souvent, et elle reste comme on l'a laissée.
import { useRef, useState, type ReactNode } from 'react';
import Icone, { type NomIcone } from './Icone';

/** Le temps de la session : aller « En rando » puis revenir ne doit pas tout refermer. */
const laissees = new Map<string, boolean>();

/** Mène à une partie de l'écran, en ouvrant tout ce qui la cache. */
export function allerA(id: string) {
  const cible = document.getElementById(id);
  const ferme = cible instanceof HTMLDetailsElement && !cible.open;
  for (let repli = cible?.closest('details'); repli; repli = repli.parentElement?.closest('details')) repli.open = true;
  // Un simple repère peut entourer la partie repliable au lieu d'en être une.
  if (cible && !cible.matches('details')) cible.querySelectorAll('details').forEach((d, i) => i === 0 && (d.open = true));
  cible?.scrollIntoView({ block: 'start' });
  // Un contenu différé arrive après l'ouverture : la page s'allonge, et l'endroit peut enfin monter en haut.
  if (ferme) cible!.addEventListener('toggle', () => requestAnimationFrame(() => cible!.scrollIntoView({ block: 'start' })), { once: true });
}

interface Props {
  id: string;
  /** Distingue les randos : chacune garde ses parties ouvertes. */
  rando: string;
  titre: string;
  icone?: NomIcone;
  resume?: string | undefined;
  /** Le résumé signale quelque chose à regarder. */
  alerte?: boolean;
  ouverte?: boolean;
  /** Contenu long à calculer : il attend la première ouverture, puis reste (un téléchargement continue, partie refermée). */
  differe?: boolean;
  children: ReactNode;
}

export default function Partie({ id, rando, titre, icone, resume, alerte = false, ouverte = false, differe = false, children }: Props) {
  const cle = `${rando}/${id}`;
  const [ouvert, setOuvert] = useState(() => laissees.get(cle) ?? ouverte);
  const dejaOuverte = useRef(ouvert);
  if (ouvert) dejaOuverte.current = true;
  return (
    <details id={id} className={icone ? 'partie illustree' : 'partie'} open={ouvert} onToggle={(e) => {
      if (e.target !== e.currentTarget) return; // une fiche dépliée à l'intérieur
      laissees.set(cle, e.currentTarget.open);
      setOuvert(e.currentTarget.open);
    }}>
      <summary>{icone && <Icone nom={icone} />}<h3>{titre}</h3>{resume && <small className={alerte ? 'trop' : undefined}>{resume}</small>}</summary>
      {(!differe || dejaOuverte.current) && children}
    </details>
  );
}
