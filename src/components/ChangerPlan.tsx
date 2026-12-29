// En route : choisir où dormir ce soir, comparer les suites possibles et adopter l'une d'elles.
import { useMemo, useState } from 'react';
import { aujourdHui, formaterJour } from '../lib/dates';
import { positionA } from '../lib/geo';
import { ARRIVEE, changerPlan, nuitsPossibles, type Plan, type Reservation } from '../lib/plan';
import { coucherSoleil, departLimite, formaterDistance, formaterDuree, formaterHeure } from '../lib/temps';
import type { Randonnee, Reglages } from '../types';
import LigneMeteo from './LigneMeteo';

interface Props {
  rando: Randonnee;
  reglages: Reglages;
  /** Avancement sur le parcours, en mètres. */
  d: number;
  surModifier: (c: Partial<Randonnee>) => void;
}

const jours = (dates: string[]) => dates.map(formaterJour).join(' et du ');

function Appel({ r }: { r: Reservation }) {
  const quoi = {
    annuler: `Annuler la nuit du ${jours(r.avant)}`,
    deplacer: `Déplacer la nuit du ${jours(r.avant)} vers celle du ${jours(r.apres)}`,
    reserver: `Réserver la nuit du ${jours(r.apres)}`,
  }[r.action];
  const tel = r.refuge.fiche?.telephones[0];
  return (
    <li>
      <strong>{r.refuge.nom}</strong> : {quoi}{' '}
      {tel ? <a className="btn" href={`tel:${tel.replace(/[^+\d]/g, '')}`} aria-label={`Appeler ${r.refuge.nom}`}>Appeler {tel}</a> : <span className="note">téléphone inconnu</span>}
    </li>
  );
}

export default function ChangerPlan({ rando, reglages, d, surModifier }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [soir, setSoir] = useState('');
  /** Plan d'avant, pour revenir en arrière, et appels à passer après le changement. */
  const [fait, setFait] = useState<{ avant: Partial<Randonnee>; reservations: Reservation[] } | null>(null);
  const jour = aujourdHui();
  // Le GPS bouge chaque seconde : un calcul tous les 100 m suffit.
  const ici = Math.round(d / 100) * 100;
  const choix = useMemo(() => (ouvert ? nuitsPossibles(rando, reglages, ici) : []), [ouvert, rando, reglages, ici]);
  const plans = useMemo(() => (ouvert && choix.some((c) => c.id === soir) ? changerPlan(rando, reglages, ici, soir, jour) : []), [ouvert, choix, rando, reglages, ici, soir, jour]);

  const adopter = (p: Plan) => {
    setFait({ avant: { nuits: rando.nuits, depart: rando.depart }, reservations: p.reservations });
    surModifier({ nuits: p.nuits, depart: p.depart });
    setSoir('');
  };
  const coucher = coucherSoleil(rando.ligne[0]!);
  const pasPartie = rando.depart !== undefined && rando.depart > jour;

  return (
    <details className="fiche" onToggle={(e) => e.target === e.currentTarget && setOuvert(e.currentTarget.open)}>
      <summary>🔀 Changer de plan</summary>
      {fait && (
        <div className="alerte" role="status">
          <p>✓ Plan modifié.{fait.reservations.length > 0 ? ' Il reste à prévenir :' : ' Aucun refuge à prévenir.'}</p>
          <ul>{fait.reservations.map((r) => <Appel key={r.refuge.id} r={r} />)}</ul>
          <button type="button" className="btn" onClick={() => { surModifier(fait.avant); setFait(null); }}>Revenir au plan d’avant</button>
        </div>
      )}
      {pasPartie ? (
        <p className="note">Départ prévu le {formaterJour(rando.depart!)}. D’ici là, changez vos nuits dans « Préparer ».</p>
      ) : (
        <>
          <label>
            Ce soir, je dors à{' '}
            <select value={soir} onChange={(e) => { setSoir(e.target.value); setFait(null); }}>
              <option value="">Choisir…</option>
              {choix.map((c) => (
                <option key={c.id} value={c.id}>{c.nom} · {c.heures < 0.05 ? 'sur place' : `${formaterDuree(c.heures)} de marche`}{rando.nuits.includes(c.id) ? ' · prévu' : ''}</option>
              ))}
            </select>
          </label>
          <p className="note">Depuis le km {(ici / 1000).toFixed(1).replace('.', ',')}, dernière position connue. Temps sans les pauses.</p>
        </>
      )}
      {plans.map((p, i) => (
        <section key={p.titre} className="but" aria-label={p.titre}>
          <small>{plans.length > 1 && i === 0 ? 'Conseillé' : plans.length > 1 ? 'Autre possibilité' : 'Nouveau plan'}</small>
          <strong>{p.titre}</strong>
          <ol className="etapes">
            {p.etapes.map((e, n) => {
              const arrivee = new Date(Date.now() + e.temps.heures * 3_600_000);
              const limite = n > 0 && !e.repos ? departLimite(positionA(rando.ligne, e.a), e.date, e.temps.heures) : null;
              return (
                <li key={e.date}>
                  <strong>{n === 0 ? 'Aujourd’hui' : formaterJour(e.date)} · {e.id === ARRIVEE ? 'arrivée' : `${e.repos ? 'repos, ' : ''}${e.nom}`}</strong>
                  {!e.repos && <span>{formaterDistance(e.temps.metres)} · + {e.temps.plus} m · − {e.temps.moins} m · {formaterDuree(e.temps.heures)}</span>}
                  {n === 0 && coucher && arrivee > coucher && e.temps.heures > 0.05 && <span className="trop">⚠ Arrivée après le coucher du soleil ({formaterHeure(coucher)}).</span>}
                  {e.temps.heures > reglages.heuresParJour + 0.01 && <span className="trop">⚠ Plus de {reglages.heuresParJour} h de marche.</span>}
                  {limite && <span className={limite.deNuit ? 'trop' : 'note'}>{limite.deNuit ? '⚠ Le jour est trop court pour cette étape.' : `Partir avant ${formaterHeure(limite.limite)}, pauses comprises.`}</span>}
                  {e.prevision && <LigneMeteo prevision={e.prevision} />}
                </li>
              );
            })}
          </ol>
          {p.reservations.length > 0 ? <ul>{p.reservations.map((r) => <Appel key={r.refuge.id} r={r} />)}</ul> : <p>Aucune réservation à changer.</p>}
          <button type="button" className="btn main" onClick={() => adopter(p)}>Adopter ce plan</button>
        </section>
      ))}
      {plans.length > 0 && <p className="note">L’appli ne sait pas s’il reste des places : appelez avant de vous engager.</p>}
    </details>
  );
}
