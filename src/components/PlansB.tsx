// Plan B de chaque étape, préparé avant de partir : s'arrêter plus tôt, rejoindre une route, passer par le bas.
import { useEffect, useRef, useState } from 'react';
import { formaterJour } from '../lib/dates';
import { versTrace } from '../lib/dessin';
import { noter } from '../lib/erreurs';
import type { Etape } from '../lib/etapes';
import { nomRoute } from '../lib/lieux';
import { replisEtape, versPlanB } from '../lib/planB';
import { appliquerDetour, chercherDetour } from '../lib/sources/contourner';
import { formaterDistance, formaterDuree } from '../lib/temps';
import { loinDeFrance } from '../lib/territoires';
import type { PlanB, Randonnee, Reglages, Trace } from '../types';

interface Props {
  rando: Randonnee;
  etapes: Etape[];
  reglages: Reglages;
  /** Absent en marche : on lit, on ne prépare plus. */
  surPlans?: (plans: PlanB[]) => void;
  surVariante?: (t: Trace) => void;
}

function Un({ rando, e, reglages, surPlans, surVariante }: Omit<Props, 'etapes'> & { e: Etape }) {
  const [etat, setEtat] = useState('');
  const [occupe, setOccupe] = useState(false);
  const present = useRef(true);
  useEffect(() => {
    present.current = true;
    return () => {
      present.current = false;
    };
  }, []);
  // La recherche dure quelques secondes : une autre étape a pu recevoir le sien entre-temps.
  const plans = useRef(rando.plansB);
  plans.current = rando.plansB;
  const { court, route, bas } = replisEtape(rando, e, reglages);

  async function chercher() {
    setOccupe(true);
    setEtat('Recherche d’un chemin plus bas…');
    try {
      const d = await chercherDetour(rando.ligne, rando.profil, { de: e.de, a: e.a, mode: 'bas' }, reglages);
      if (!present.current) return;
      if (d) surPlans?.([...(plans.current ?? []), versPlanB(d)]);
      setEtat(d ? '' : 'Pas de chemin nettement plus bas entre ces deux points.');
    } catch (err) {
      noter('plan B', err);
      if (present.current) setEtat(navigator.onLine ? 'L’IGN n’a pas répondu. Réessayez.' : 'Pas de réseau : à préparer avec une connexion.');
    } finally {
      if (present.current) setOccupe(false);
    }
  }

  return (
    <li>
      <strong>{formaterJour(e.date)} · {e.nom}</strong>
      <span>{court ? `Plus court : s’arrêter à ${court.poi.nom}, ${formaterDuree(court.heures)} au lieu de ${formaterDuree(e.temps.heures)}. ${court.poi.detail}.` : 'Aucun abri connu en chemin.'}</span>
      <span>{route ? `Quitter : après ${formaterDistance(route.avant)}, ${nomRoute(route.sortie)} à ${formaterDuree(route.heures)} par les sentiers.` : rando.sorties ? 'Aucune route facile à rejoindre en chemin.' : 'Échappatoires pas encore lues.'}</span>
      {bas && <span>Par le bas : {formaterDistance(bas.metres)}, + {bas.plus} m, {formaterDuree(bas.heures)}, sans dépasser {bas.haut} m au lieu de {bas.hautPrevu} m. En pointillés verts sur la carte.</span>}
      {etat && <span role="status">{etat}</span>}
      {surPlans && !loinDeFrance(rando.ligne) && (
        <div className="ligne">
          {!bas && <button type="button" className="btn" disabled={occupe} aria-label={`Chercher un chemin plus bas, ${formaterJour(e.date)}`} onClick={() => void chercher()}>Chercher par le bas</button>}
          {bas && surVariante && <button type="button" className="btn" onClick={() => surVariante(versTrace(`${rando.nom.replace(/ \([\d\s,.]+ k?m\)$/, '')} (par le bas)`, appliquerDetour(rando.ligne, bas)))}>En faire une rando</button>}
          {bas && <button type="button" className="btn" onClick={() => surPlans((rando.plansB ?? []).filter((p) => p !== bas))}>Retirer</button>}
        </div>
      )}
    </li>
  );
}

export default function PlansB({ etapes, ...reste }: Props) {
  const marchees = etapes.filter((e) => !e.repos);
  if (!marchees.length) return null;
  return (
    <details className="fiche">
      <summary>{reste.surPlans ? 'Plan B de chaque étape' : 'Plan B du jour'}</summary>
      <ul className="etapes liste">{marchees.map((e) => <Un key={`${e.de}-${e.a}`} e={e} {...reste} />)}</ul>
      <p className="note">Sentiers de l’IGN : ni l’état, ni la difficulté, ni l’ouverture des abris ne sont garantis.</p>
    </details>
  );
}
