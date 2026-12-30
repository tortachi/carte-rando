// En route : choisir où dormir ce soir, comparer les suites possibles et adopter l'une d'elles.
import Icone from './Icone';
import { useFigee } from '../hooks/useFigee';
import { noterDans } from '../lib/erreurs';
import { useEffect, useMemo, useState } from 'react';
import { creerBivouac, emplacements, garderBivouacs } from '../lib/bivouac';
import { lireRelief } from '../lib/db';
import { aujourdHui, formaterJour } from '../lib/dates';
import { estBivouac } from '../lib/etapes';
import { longueur, positionA } from '../lib/geo';
import { ARRIVEE, changerPlan, nuitsPossibles, type Plan, type Reservation } from '../lib/plan';
import { arriveeSansJour, departLimite, direDetour, formaterDistance, formaterDuree, formaterHeure, PART_PAUSES } from '../lib/temps';
import { telephonesDe } from '../lib/sources/overpass';
import type { Relief } from '../lib/relief';
import type { Randonnee, Reglages } from '../types';
import { AvisBivouac } from './Bivouac';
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
  const tel = telephonesDe(r.refuge)[0];
  return (
    <li>
      <strong>{r.refuge.nom}</strong> : {quoi}{' '}
      {tel ? <a className="btn" href={`tel:${tel.replace(/[^+\d]/g, '')}`} aria-label={`Appeler ${r.refuge.nom}`}>Appeler {tel}</a> : <span className="note">téléphone inconnu</span>}
    </li>
  );
}

export default function ChangerPlan({ rando: preparee, reglages, d, surModifier }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [soir, setSoir] = useState('');
  /** Plan d'avant, pour revenir en arrière, et appels à passer après le changement. */
  const [fait, setFait] = useState<{ avant: Partial<Randonnee>; reservations: Reservation[] } | null>(null);
  const jour = aujourdHui();
  // Le GPS bouge chaque seconde : un calcul tous les 100 m suffit.
  const ici = Math.round(d / 100) * 100;
  const [relief, setRelief] = useState<Relief | null>(null);
  const { ligne } = useFigee(preparee);
  useEffect(() => {
    if (ouvert && reglages.tente) void lireRelief(ligne).then(setRelief).catch(noterDans('relief gardé'));
  }, [ouvert, reglages.tente, ligne]);
  // Sous la tente, on peut aussi s'arrêter hors des refuges, y compris ici même.
  const libres = useMemo(() => (ouvert && reglages.tente ? emplacements(preparee, reglages, relief) : []), [ouvert, preparee, reglages, relief]);
  const rando = useMemo(() => {
    if (!ouvert || !reglages.tente) return preparee;
    const total = longueur(preparee.ligne);
    const surPlace = ici > 100 && ici < total - 100 ? [creerBivouac(preparee, ici)] : [];
    const deja = new Set(preparee.pois.map((p) => p.id));
    const pois = [...preparee.pois, ...[...libres, ...surPlace].filter((p, i, l) => !deja.has(p.id) && l.findIndex((q) => q.id === p.id) === i)];
    return { ...preparee, pois: pois.sort((a, b) => a.d - b.d) };
  }, [ouvert, preparee, reglages.tente, libres, ici]);
  const choix = useMemo(() => (ouvert ? nuitsPossibles(rando, reglages, ici) : []), [ouvert, rando, reglages, ici]);
  const plans = useMemo(() => (ouvert && choix.some((c) => c.id === soir) ? changerPlan(rando, reglages, ici, soir, jour) : []), [ouvert, choix, rando, reglages, ici, soir, jour]);

  const tentes = rando.pois.some(estBivouac);
  const adopter = (p: Plan) => {
    setFait({ avant: { nuits: preparee.nuits, depart: preparee.depart, ...(tentes ? { pois: preparee.pois } : {}) }, reservations: p.reservations });
    surModifier({ nuits: p.nuits, depart: p.depart, ...(tentes ? { pois: garderBivouacs(preparee.pois, rando.pois, p.nuits) } : {}) });
    setSoir('');
  };
  const pasPartie = rando.depart !== undefined && rando.depart > jour;

  return (
    <details className="fiche" onToggle={(e) => e.target === e.currentTarget && setOuvert(e.currentTarget.open)}>
      <summary><Icone nom="comparer" /><span>Changer de plan</span></summary>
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
              const arrivee = new Date(Date.now() + e.temps.heures * (1 + PART_PAUSES) * 3_600_000);
              const tard = n === 0 && e.temps.heures > 0.05 ? arriveeSansJour(rando.ligne[0]!, arrivee) : null;
              const limite = n > 0 && !e.repos ? departLimite(positionA(rando.ligne, e.a), e.date, e.temps.heures) : null;
              return (
                <li key={e.date}>
                  <strong>{n === 0 ? 'Aujourd’hui' : formaterJour(e.date)} · {e.id === ARRIVEE ? 'arrivée' : `${e.repos ? 'repos, ' : ''}${e.nom}`}</strong>
                  {!e.repos && <span>{formaterDistance(e.temps.metres)} · + {e.temps.plus} m · − {e.temps.moins} m · {formaterDuree(e.temps.heures)}{direDetour(e.detour) && ` · ${direDetour(e.detour)}`}</span>}
                  {tard && <span className="trop">⚠ Arrivée {tard}.</span>}
                  {e.temps.heures > reglages.heuresParJour + 0.01 && <span className="trop">⚠ Plus de {reglages.heuresParJour} h de marche.</span>}
                  {limite && <span className={limite.deNuit ? 'trop' : 'note'}>{limite.deNuit ? '⚠ Le jour est trop court pour cette étape.' : `Partir avant ${formaterHeure(limite.limite)}, pauses comprises.`}</span>}
                  {estBivouac(e) && <AvisBivouac rando={rando} d={e.a} reglages={reglages} />}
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
