// Niveau des rivières mesurées près du parcours : la liste avant de partir, le prochain gué en marche.
import type { Relecture } from '../hooks/useRelecture';
import { formaterInstant } from '../lib/dates';
import { aCraindre, direRiviere, gueDevant } from '../lib/rivieres';
import { formaterDistance } from '../lib/temps';
import type { Difficulte, Riviere, Rivieres } from '../types';

const RESERVE = 'Un petit torrent peut monter bien plus vite qu’une rivière mesurée : c’est sur place que l’on juge.';

const Ligne = ({ r }: { r: Riviere }) => (
  <>
    <strong>{aCraindre(r) && '⚠ '}{r.nom}</strong>
    <small className="note">{direRiviere(r)}. Station à {formaterDistance(r.ecart)} du parcours, vers le km {(r.d / 1000).toFixed(0)}, le {formaterInstant(r.le)}.</small>
  </>
);

export default function NiveauRivieres({ rivieres, relecture: { etat, lire } }: { rivieres: Rivieres | undefined; relecture: Relecture }) {
  return (
    <>
      {etat === 'lecture' && !rivieres && <p className="note" role="status">Lecture des stations de mesure…</p>}
      {etat === 'echec' && <p className="note" role="status">Niveaux non lus : réseau absent ou service occupé.{rivieres && ' Les anciens restent affichés.'} <button type="button" className="btn" onClick={() => void lire()}>Réessayer</button></p>}
      {rivieres && (rivieres.stations.length ? (
        <>
          <ul className="liste">{rivieres.stations.map((r) => <li key={r.id}><Ligne r={r} /></li>)}</ul>
          <p className="note">{RESERVE} Mesures : <a href="https://hubeau.eaufrance.fr/" target="_blank" rel="noopener noreferrer">Hub’Eau</a> (Licence Ouverte).</p>
        </>
      ) : <p className="note">Aucune rivière mesurée en ce moment à moins de 8 km.</p>)}
    </>
  );
}

const JOUR_MS = 86_400_000;

/** En marche : le gué des 5 prochains kilomètres, avec la rivière mesurée la plus proche. */
export function GueDevant({ rivieres, difficulte, d }: { rivieres: Rivieres | undefined; difficulte: Difficulte | undefined; d: number }) {
  const gue = gueDevant(rivieres, difficulte, d, 5000);
  if (!gue) return null;
  const { de, station } = gue;
  const vieux = Date.now() - station.le > JOUR_MS;
  return (
    <section className="but" aria-label="Rivière avant le gué">
      <small>🌊 Gué {de > d ? `dans ${formaterDistance(de - d)}` : 'ici'} : la rivière mesurée la plus proche</small>
      <Ligne r={station} />
      {vieux ? <p className="alerte">⚠ Mesure de plus d’un jour : elle ne dit plus rien d’aujourd’hui.</p>
        : aCraindre(station) && <p className="alerte">⚠ L’eau est haute ou monte : le gué peut être infranchissable. Prévoyez de faire demi-tour.</p>}
      <p className="note">{RESERVE}</p>
    </section>
  );
}
