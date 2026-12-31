// « Mes randos en chiffres » : kilomètres, dénivelé, jours et nuits, d'après les traces gardées sur ce téléphone.
import { useEffect, useState } from 'react';
import { faireBilan, type Annee, type Bilan as Chiffres } from '../lib/bilan';
import { journees } from '../lib/carnet';
import { aujourdHui, formaterInstant, formaterJour } from '../lib/dates';
import { atteints, type Atteint } from '../lib/sommets';
import { useDivers } from '../hooks/useDivers';
import { lireJournal } from '../lib/db';
import { noterDans } from '../lib/erreurs';
import { formaterDistance, formaterDuree } from '../lib/temps';
import type { Randonnee } from '../types';
import Icone from './Icone';

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const metres = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} m`;

function Ligne({ a }: { a: Annee }) {
  return (
    <section aria-label={a.annee}>
      <h4>{a.annee}</h4>
      <dl className="chiffres">
        <div><dt>Distance</dt><dd>{formaterDistance(a.metres)}</dd></div>
        <div><dt>Montée</dt><dd>{metres(a.plus)}</dd></div>
        <div><dt>Marche</dt><dd>{formaterDuree(a.heures)}</dd></div>
      </dl>
      <p className="note">{[pluriel(a.randos, 'rando'), pluriel(a.jours, 'jour'), a.nuits && pluriel(a.nuits, 'nuit')].filter(Boolean).join(', ')}</p>
    </section>
  );
}

function Objectif({ km, fait, annee, surChanger }: { km: number | undefined; fait: number; annee: string; surChanger: (km: number | undefined) => void }) {
  return (
    <section aria-label="Objectif de l’année">
      <label>Objectif {annee} (km)<input key={km ?? ''} type="number" min="1" max="20000" inputMode="numeric" defaultValue={km ?? ''} placeholder="aucun" onBlur={(e) => {
        const v = e.target.value === '' ? undefined : Number(e.target.value);
        if (v !== km && (v === undefined || (v >= 1 && v <= 20_000))) surChanger(v);
      }} /></label>
      {km && <><progress max={km} value={Math.min(km, fait)} aria-label="Part de l’objectif" /><p>{Math.round(fait)} km sur {km}{fait >= km ? ' : objectif atteint !' : `, encore ${Math.ceil(km - fait)} km`}</p></>}
    </section>
  );
}

export default function Bilan({ randos }: { randos: Randonnee[] }) {
  const [ouvert, setOuvert] = useState(false);
  const [bilan, setBilan] = useState<Chiffres | null>();
  const [sommets, setSommets] = useState<Atteint[]>([]);
  const { divers, changer } = useDivers();
  const [echec, setEchec] = useState(false);

  const annee = aujourdHui().slice(0, 4);
  useEffect(() => {
    if (!ouvert) return;
    let abandonne = false;
    setEchec(false);
    void (async () => {
      const marchees = [];
      const hauts: Atteint[] = [];
      // Une trace à la fois : toutes ensemble, de longues randos rempliraient la mémoire.
      for (const r of randos) {
        const points = await lireJournal(r.id);
        marchees.push({ id: r.id, nom: r.nom, jours: journees(points, r.profil) });
        hauts.push(...atteints(r, points));
      }
      if (abandonne) return;
      setBilan(faireBilan(marchees));
      setSommets(hauts.sort((a, b) => b.date - a.date));
    })().catch((e) => {
      noterDans('bilan des randos')(e);
      if (!abandonne) setEchec(true);
    });
    return () => {
      abandonne = true;
    };
  }, [ouvert, randos]);

  if (!randos.length) return null;
  return (
    <details className="fiche bilan" onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary><Icone nom="etapes" />Mes randos en chiffres</summary>
      {echec ? <p className="alerte">Traces illisibles pour le moment : refermez, puis rouvrez.</p>
        : bilan === undefined ? <p className="note">Lecture des traces…</p>
          : bilan === null ? <p>Rien de marché pour l’instant. En rando, démarrez le GPS : la trace s’enregistre et les chiffres s’ajoutent ici.</p>
            : (
              <>
                {divers && <Objectif km={divers.objectifKm} fait={(bilan.annees.find((a) => a.annee === annee)?.metres ?? 0) / 1000} annee={annee} surChanger={(objectifKm) => void changer({ objectifKm })} />}
                {bilan.annees.length > 1 && <Ligne a={bilan.total} />}
                {bilan.annees.map((a) => <Ligne key={a.annee} a={a} />)}
                <h4>Records</h4>
                <p>Plus longue journée : {formaterDistance(bilan.plusLongue.jour.metres)}, {formaterJour(bilan.plusLongue.jour.date)} {bilan.plusLongue.jour.date.slice(0, 4)} ({bilan.plusLongue.nom})</p>
                {bilan.plusHaute && <p>Plus grosse montée : {metres(bilan.plusHaute.jour.plus)}, {formaterJour(bilan.plusHaute.jour.date)} {bilan.plusHaute.jour.date.slice(0, 4)} ({bilan.plusHaute.nom})</p>}
                {sommets.length > 0 && (
                  <details><summary>Sommets et cols atteints ({new Set(sommets.map((s) => s.nom)).size})</summary>
                    <ul className="liste">{sommets.map((s) => <li key={`${s.nom}-${s.date}`}>{s.nom}<small>{formaterInstant(s.date)}</small></li>)}</ul>
                  </details>
                )}
                <p className="note">D’après les traces GPS de ce téléphone. Retirer une rando, ou remettre son suivi à zéro, retire aussi ses chiffres.</p>
              </>
            )}
    </details>
  );
}
