// « Mes repères » : poser un point avec une note, ici ou en touchant la carte. Marche sans réseau.
import { useEffect, useRef, useState } from 'react';
import type { Releve } from '../lib/gps';
import { ajouterRepere, creerRepere, MAX_NOTE, MAX_REPERES, nomRepere, TYPES_REPERE } from '../lib/reperes';
import { formaterDistance } from '../lib/temps';
import type { Position, Randonnee, Repere, TypeRepere } from '../types';

/** Attend qu'on touche la carte ; null annule l'attente. */
export type Poser = (surTouche: ((p: Position) => void) | null) => void;

interface Props {
  rando: Randonnee;
  surModifier: (c: Partial<Randonnee>) => void;
  surPoser: Poser;
  surCentrer: (p: Position) => void;
  /** En marche : position GPS, et avancement le long du tracé. */
  releve?: Releve | null;
  d?: number;
}

/** Au-delà, « ici » serait faux : mieux vaut toucher la carte. */
const PRECISION_MAX_M = 100;

export default function Reperes({ rando, surModifier, surPoser, surCentrer, releve, d }: Props) {
  const [type, setType] = useState<TypeRepere>('bivouac');
  const [note, setNote] = useState('');
  const [attente, setAttente] = useState(false);
  const [etat, setEtat] = useState('');
  const { reperes = [] } = rando;
  // La carte peut être touchée bien plus tard : la rando a pu changer entre-temps.
  const courante = useRef({ rando, surModifier });
  courante.current = { rando, surModifier };
  // Écran quitté pendant l'attente : la carte ne doit plus rien poser.
  const arreter = useRef(surPoser);
  arreter.current = surPoser;
  useEffect(() => () => arreter.current(null), []);

  const ajouter = (position: Position) => {
    const { rando: { ligne, reperes: deja }, surModifier: modifier } = courante.current;
    const r = creerRepere(ligne, position, type, note);
    modifier({ reperes: ajouterRepere(deja, r) });
    setNote('');
    setAttente(false);
    setEtat(`${TYPES_REPERE[type].signe} Repère posé${r.ecart > 50 ? `, à ${formaterDistance(r.ecart)} du parcours` : ''}.`);
  };
  const attendre = (oui: boolean) => {
    setAttente(oui);
    setEtat('');
    surPoser(oui ? ajouter : null);
  };
  const retirer = (r: Repere) => {
    if (confirm(`Retirer le repère « ${nomRepere(r)} » ?`)) surModifier({ reperes: reperes.filter((x) => x !== r) });
  };
  const ici = releve && releve.precision <= PRECISION_MAX_M ? releve.position : null;

  return (
    <div className="mes-reperes">
      {reperes.length > 0 && (
        <ul className="liste">
          {reperes.map((r) => (
            <li key={r.id}>
              <strong>{TYPES_REPERE[r.type].signe} {nomRepere(r)}</strong>
              <small>
                km {(r.d / 1000).toFixed(1).replace('.', ',')}
                {d !== undefined && (r.d > d + 50 ? ` · dans ${formaterDistance(r.d - d)}` : r.d < d - 50 ? ' · dépassé' : ' · ici')}
                {r.ecart > 50 && ` · à ${formaterDistance(r.ecart)} du parcours`}
                {' · '}{new Date(r.le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
              </small>
              <div className="ligne">
                <button type="button" className="btn" aria-label={`Voir ${nomRepere(r)} sur la carte`} onClick={() => surCentrer(r.position)}>Voir</button>
                <button type="button" className="btn" aria-label={`Retirer ${nomRepere(r)}`} onClick={() => retirer(r)}>Retirer</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {reperes.length >= MAX_REPERES ? <p className="note">{MAX_REPERES} repères au plus : retirez-en un d’abord.</p> : (
        <>
          <label className="bloc">Ce que c’est
            <select value={type} disabled={attente} onChange={(e) => setType(e.target.value as TypeRepere)}>
              {(Object.keys(TYPES_REPERE) as TypeRepere[]).map((t) => <option key={t} value={t}>{TYPES_REPERE[t].signe} {TYPES_REPERE[t].nom}</option>)}
            </select>
          </label>
          <label className="bloc">Note (facultative)
            <input type="text" maxLength={MAX_NOTE} value={note} disabled={attente} placeholder="Replat à l’abri du vent" onChange={(e) => setNote(e.target.value)} />
          </label>
          {attente ? (
            <p className="alerte" role="status">Touchez l’endroit sur la carte. <button type="button" className="btn" onClick={() => attendre(false)}>Annuler</button></p>
          ) : (
            <div className="ligne">
              {releve !== undefined && <button type="button" className="btn main" disabled={!ici} onClick={() => ici && ajouter(ici)}>Poser ici</button>}
              <button type="button" className={releve === undefined ? 'btn main' : 'btn'} onClick={() => attendre(true)}>Placer sur la carte</button>
            </div>
          )}
          {releve !== undefined && !ici && !attente && <p className="note">« Poser ici » demande une position GPS récente, à {PRECISION_MAX_M} m près : touchez « Me situer ».</p>}
        </>
      )}
      <p role="status">{etat}</p>
      <p className="note">Gardés sur ce téléphone et dans votre sauvegarde. Ils partent dans le fichier GPX, jamais dans une rando partagée ni dans un lien.</p>
    </div>
  );
}
