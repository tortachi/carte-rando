// Nom d'une rando et étiquettes : la renommer, la ranger.
import { useState, type FormEvent } from 'react';
import { ETIQUETTES, etiquettesDe, MAX_ETIQUETTE } from '../lib/dejaMarchee';
import type { Randonnee } from '../types';
import Icone from './Icone';

interface Props {
  rando: Randonnee;
  randos: Randonnee[];
  surModifier: (c: Partial<Randonnee>) => unknown;
}

export default function Ranger({ rando, randos, surModifier }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState(rando.nom);
  const [ajout, setAjout] = useState('');
  const siennes = rando.etiquettes ?? [];
  const proposees = [...new Set([...ETIQUETTES, ...etiquettesDe(randos), ...siennes])];

  const changer = (e: string, oui: boolean) => surModifier({ etiquettes: oui ? [...new Set([...siennes, e])].slice(0, 20) : siennes.filter((x) => x !== e) });
  const renommer = (e: FormEvent) => {
    e.preventDefault();
    if (nom.trim()) surModifier({ nom: nom.trim() });
    setOuvert(false);
  };
  const ajouter = (e: FormEvent) => {
    e.preventDefault();
    if (ajout.trim()) changer(ajout.trim(), true);
    setAjout('');
  };

  return (
    <>
      <div className="titre">
        <h2>{rando.nom}</h2>
        <button type="button" className="btn" aria-label="Renommer ou ranger" title="Renommer ou ranger" aria-expanded={ouvert} onClick={() => { setNom(rando.nom); setOuvert(!ouvert); }}><Icone nom="crayon" /></button>
      </div>
      {ouvert ? (
        <section className="ranger" aria-label="Renommer ou ranger">
          <form className="ligne" onSubmit={renommer}>
            <input type="text" value={nom} maxLength={120} required aria-label="Nom de la rando" onChange={(e) => setNom(e.target.value)} />
            <button className="btn main">Renommer</button>
          </form>
          <div className="etiquettes" role="group" aria-label="Étiquettes">
            {proposees.map((e) => <button key={e} type="button" className="btn" aria-pressed={siennes.includes(e)} onClick={() => changer(e, !siennes.includes(e))}>{e}</button>)}
          </div>
          <form className="ligne" onSubmit={ajouter}>
            <input type="text" value={ajout} maxLength={MAX_ETIQUETTE} placeholder="Autre étiquette" aria-label="Autre étiquette" onChange={(e) => setAjout(e.target.value)} />
            <button className="btn">Ajouter</button>
          </form>
        </section>
      ) : siennes.length > 0 && <p className="note">{siennes.join(', ')}</p>}
    </>
  );
}
