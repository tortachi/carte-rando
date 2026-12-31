// Liste du sac à cocher, adaptée à la rando et à la météo relevée.
import Icone from './Icone';
import ListesSac from './ListesSac';
import { useMemo, useState, type FormEvent } from 'react';
import { preparerSac } from '../lib/sac';
import type { Complet, Randonnee, Reglages } from '../types';

interface Props {
  rando: Randonnee;
  reglages: Reglages;
  surModifier: (c: Partial<Randonnee>) => void;
}

export default function Sac({ rando, reglages, surModifier }: Props) {
  const { pois, lieux, commerces, signalements, nuits, profil, meteo, pentes, depart, ligne } = rando;
  const { rayons, meteoConnue } = useMemo(
    () => preparerSac({ pois, lieux, commerces, signalements, nuits, profil, meteo, pentes, depart, ligne } satisfies Complet<typeof preparerSac>, reglages),
    [pois, lieux, commerces, signalements, nuits, profil, meteo, pentes, depart, ligne, reglages],
  );
  const [ajout, setAjout] = useState('');
  const perso = rando.sacPerso ?? [];
  const tous = [
    ...rayons,
    ...(perso.length ? [{ titre: 'Mes ajouts', affaires: perso.map((nom) => ({ id: `perso:${nom}`, nom, raison: undefined })) }] : []),
  ];
  const prets = new Set(rando.sac ?? []);
  const nombre = tous.reduce((s, r) => s + r.affaires.length, 0);
  const faits = tous.reduce((s, r) => s + r.affaires.filter((x) => prets.has(x.id)).length, 0);

  const cocher = (id: string, oui: boolean) => surModifier({ sac: oui ? [...prets, id] : [...prets].filter((x) => x !== id) });
  const ajouter = (e: FormEvent) => {
    e.preventDefault();
    const nom = ajout.trim().slice(0, 80);
    if (nom && !perso.includes(nom)) surModifier({ sacPerso: [...perso, nom] });
    setAjout('');
  };

  return (
    <details className="fiche">
      <summary><Icone nom="sac" /><span>Mon sac ({faits} sur {nombre})</span></summary>
      {!meteoConnue && <p className="note">Liste établie en partie d’après la saison : la météo de certains jours manque encore. Actualisez à l’approche du départ.</p>}
      {tous.map((r) => (
        <fieldset key={r.titre} className="rayon">
          <legend>{r.titre}</legend>
          {r.affaires.map((x) => (
            <div key={x.id} className="affaire">
              <label className="coche">
                <input type="checkbox" checked={prets.has(x.id)} onChange={(e) => cocher(x.id, e.target.checked)} />
                <span>{x.nom}{x.raison && <small className="note"> {x.raison}</small>}</span>
              </label>
              {x.id.startsWith('perso:') && (
                <button type="button" className="btn" aria-label={`Retirer ${x.nom}`} onClick={() => surModifier({ sacPerso: perso.filter((n) => n !== x.nom), sac: [...prets].filter((n) => n !== x.id) })}>✕</button>
              )}
            </div>
          ))}
        </fieldset>
      ))}
      <form className="ligne" onSubmit={ajouter}>
        <input type="text" value={ajout} maxLength={80} onChange={(e) => setAjout(e.target.value)} placeholder="Ajouter une affaire" aria-label="Affaire à ajouter" />
        <button className="btn">Ajouter</button>
      </form>
      <ListesSac rando={rando} affaires={tous.flatMap((r) => r.affaires)} prets={tous.flatMap((r) => r.affaires.map((x) => x.id)).filter((id) => prets.has(id))} surModifier={surModifier} />
      {faits > 0 && <button type="button" className="btn" onClick={() => surModifier({ sac: [] })}>Tout décocher</button>}
    </details>
  );
}
