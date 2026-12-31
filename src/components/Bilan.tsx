// « Mes randos en chiffres » : kilomètres, dénivelé, jours et nuits, d'après les traces gardées sur ce téléphone.
import { useEffect, useState } from 'react';
import { faireBilan, type Annee, type Bilan as Chiffres } from '../lib/bilan';
import { journees } from '../lib/carnet';
import { formaterJour } from '../lib/dates';
import { lireJournal } from '../lib/db';
import { relier } from '../lib/relier';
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

export default function Bilan({ randos }: { randos: Randonnee[] }) {
  const [ouvert, setOuvert] = useState(false);
  const [bilan, setBilan] = useState<Chiffres | null>();
  const [echec, setEchec] = useState(false);

  useEffect(() => {
    if (!ouvert) return;
    let abandonne = false;
    setEchec(false);
    void (async () => {
      const marchees = [];
      // Une trace à la fois : toutes ensemble, de longues randos rempliraient la mémoire.
      for (const r of randos) marchees.push({ id: r.id, nom: r.nom, jours: journees(relier(await lireJournal(r.id), r.ligne), r.profil) });
      if (!abandonne) setBilan(faireBilan(marchees));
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
          : bilan === null ? <p>Rien de marché pour l’instant. En rando, touchez « Me situer » au départ, de temps en temps et à l’arrivée : les chiffres s’ajoutent ici.</p>
            : (
              <>
                {bilan.annees.length > 1 && <Ligne a={bilan.total} />}
                {bilan.annees.map((a) => <Ligne key={a.annee} a={a} />)}
                <h4>Records</h4>
                <p>Plus longue journée : {formaterDistance(bilan.plusLongue.jour.metres)}, {formaterJour(bilan.plusLongue.jour.date)} {bilan.plusLongue.jour.date.slice(0, 4)} ({bilan.plusLongue.nom})</p>
                {bilan.plusHaute && <p>Plus grosse montée : {metres(bilan.plusHaute.jour.plus)}, {formaterJour(bilan.plusHaute.jour.date)} {bilan.plusHaute.jour.date.slice(0, 4)} ({bilan.plusHaute.nom})</p>}
                <p className="note">D’après les positions gardées sur ce téléphone, reliées par le tracé ; pauses comprises entre deux positions éloignées. Retirer une rando, ou remettre son suivi à zéro, retire aussi ses chiffres.</p>
              </>
            )}
    </details>
  );
}
