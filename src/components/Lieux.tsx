// Ce qu'il y a à voir en chemin, par catégorie, avec la source et la date de chaque lieu.
import { memo } from 'react';
import { CATEGORIES, provenance } from '../lib/lieux';
import type { CategorieLieu, Lieu } from '../types';

function Lieux({ lieux }: { lieux: Lieu[] }) {
  const presentes = (Object.keys(CATEGORIES) as CategorieLieu[]).filter((c) => lieux.some((l) => l.categorie === c));
  if (!presentes.length) return <p className="note">Aucun lieu connu près du tracé.</p>;
  return (
    <>
      {presentes.map((c) => {
        const liste = lieux.filter((l) => l.categorie === c);
        return (
          <details key={c} id={`lieux-${c}`} className="fiche">
            <summary>{CATEGORIES[c].signe} {CATEGORIES[c].titre} ({liste.length})</summary>
            <ul className="liste">
              {liste.map((l) => (
                <li key={l.id}>
                  <strong>{l.remarquable && '⭐ '}{l.nom}</strong>
                  <small>km {(l.d / 1000).toFixed(1).replace('.', ',')} · {l.nature} · à {Math.round(l.ecart)} m du tracé</small>
                  <small>{provenance(l)}</small>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
      <p className="note">⭐ : lieu important selon l’IGN. Eau : potabilité et débit non garantis.</p>
    </>
  );
}

export default memo(Lieux);
