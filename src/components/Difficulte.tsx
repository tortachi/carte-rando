// Difficulté du chemin et passages délicats : avant de partir en détail, en marche les prochains seulement.
import { delicatsDevant, direConnu, niveauMax, NIVEAUX, nomDelicat, serieux, TYPES_DELICAT } from '../lib/difficulte';
import { formaterDistance } from '../lib/temps';
import type { Delicat, Difficulte as Donnees } from '../types';

const km = (m: number) => (m / 1000).toFixed(1).replace('.', ',');

export default function Difficulte({ donnees, total, etat, surLire }: { donnees: Donnees | undefined; total: number; etat: '' | 'lecture' | 'echec'; surLire: () => void }) {
  const max = donnees ? niveauMax(donnees) : 0;
  return (
    <>
      {etat === 'lecture' && <p className="note" role="status">Lecture de la difficulté dans OpenStreetMap : jusqu’à une minute…</p>}
      {etat === 'echec' && <p className="note" role="status">Difficulté non lue : le service d’OpenStreetMap ne répond pas. <button type="button" className="btn" onClick={surLire}>Réessayer</button></p>}
      {!donnees && !etat && <p className="note">Pas encore lue. <button type="button" className="btn" onClick={surLire}>Lire maintenant</button></p>}
      {donnees && (
        <>
          {max > 0 && <p>Au plus <strong>T{max}, {NIVEAUX[max]!.nom}</strong> : {NIVEAUX[max]!.detail}.</p>}
          <p className="note">{direConnu(donnees, total)} Ce qui n’est pas renseigné n’est pas forcément facile.</p>
          {donnees.passages.length > 0 ? (
            <ul className="liste">
              {donnees.passages.map((p) => (
                <li key={`${p.type}${p.niveau ?? ''}-${p.de}`}>
                  <strong>{TYPES_DELICAT[p.type].signe} {nomDelicat(p)}</strong>
                  <small className="note"> km {km(p.de)}{p.a - p.de > 50 && `, sur ${formaterDistance(p.a - p.de)}`}</small>
                </li>
              ))}
            </ul>
          ) : <p>Aucun passage délicat signalé.</p>}
          {max > 0 && (
            <details className="fiche">
              <summary>Que veulent dire T1 à T6 ?</summary>
              <ul>{Object.entries(NIVEAUX).map(([n, x]) => <li key={n}><strong>T{n}, {x.nom}</strong> : {x.detail}.</li>)}</ul>
              <p className="note">Échelle du Club alpin suisse, pour un terrain sec et sans neige.</p>
            </details>
          )}
        </>
      )}
    </>
  );
}

/** Ce qui vient dans les 3 km ; un avertissement en grand juste avant ce qui est sérieux. */
export function DelicatsDevant({ donnees, d }: { donnees: Donnees | undefined; d: number }) {
  const suivants = delicatsDevant(donnees, d, 3000).slice(0, 4);
  if (!suivants.length) return null;
  const dire = (p: Delicat) => (p.de <= d ? (p.a - d > 50 ? `ici, encore ${formaterDistance(p.a - d)}` : 'ici') : `dans ${formaterDistance(p.de - d)}`);
  const proche = suivants.find((p) => serieux(p) && p.de - d <= 300);
  return (
    <section id="nav-delicats" className="but" aria-label="Passages délicats">
      {proche && <p className="alerte" role="status">⚠ {nomDelicat(proche)} {dire(proche)}. {proche.niveau ? `${NIVEAUX[proche.niveau]!.detail[0]!.toUpperCase()}${NIVEAUX[proche.niveau]!.detail.slice(1)}.` : 'En cas de doute, faites demi-tour.'}</p>}
      <small>Passages délicats dans les 3 km</small>
      {suivants.map((p) => <p key={`${p.type}${p.niveau ?? ''}-${p.de}`}>{TYPES_DELICAT[p.type].signe} {nomDelicat(p)} : {dire(p)}</p>)}
      <p className="note">D’après OpenStreetMap. D’autres passages peuvent manquer.</p>
    </section>
  );
}
