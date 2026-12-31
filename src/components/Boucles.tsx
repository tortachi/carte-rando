// Proposer une boucle : un départ, une durée, et jusqu'à trois idées par les sentiers.
import { useEffect, useRef, useState } from 'react';
import type { Vue } from '../lib/ensemble';
import { noter } from '../lib/erreurs';
import { versOu } from '../lib/pentes';
import { bouclesAutour, HEURES_MAX, SansDepart, type Boucle } from '../lib/sources/boucles';
import { formaterDistance, formaterDuree } from '../lib/temps';
import type { Position, Reglages, Trace } from '../types';
import ChercherLieu from './ChercherLieu';
import type { Poser } from './Reperes';

export const COULEURS_BOUCLES = ['#1f5c45', '#6b21a8', '#b45309'];

interface Props {
  reglages: Reglages;
  /** Gardées par l'écran « Préparer » : on revient à la liste après avoir ouvert une boucle. */
  boucles: Boucle[];
  surBoucles: (b: Boucle[]) => void;
  surPoser: Poser;
  surCentrer: (p: Position) => void;
  surOuvrir: (t: Trace) => void;
  surMontrer: (v: Vue[] | null) => void;
}

const nomDe = (b: Boucle): string => `Boucle ${versOu(b.cap)}`;
const traceDe = (b: Boucle): Trace => ({ nom: nomDe(b), source: 'dessin', morceaux: [b.ligne], altitudes: b.altitudes });
export const vuesDe = (boucles: Boucle[]): Vue[] =>
  boucles.map((b, i) => ({ id: `boucle-${i}`, nom: nomDe(b), marchee: false, lignes: [b.ligne], couleur: COULEURS_BOUCLES[i]!, trace: traceDe(b), detail: `${formaterDistance(b.metres)}, + ${b.plus} m, ${formaterDuree(b.heures)}` }));

export default function Boucles({ reglages, boucles, surBoucles, surPoser, surCentrer, surOuvrir, surMontrer }: Props) {
  const [heures, setHeures] = useState('3');
  const [montee, setMontee] = useState('');
  const [etat, setEtat] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [attente, setAttente] = useState(false);
  const monte = useRef(true);
  const arreter = useRef(surPoser);
  arreter.current = surPoser;
  useEffect(() => {
    monte.current = true;
    return () => {
      monte.current = false;
      arreter.current(null); // écran quitté : la carte ne doit plus rien attendre
    };
  }, []);

  const chercher = async (depart: Position) => {
    const h = Number(heures);
    setAttente(false);
    if (!(h >= 1 && h <= HEURES_MAX)) return setEtat(`Choisissez entre 1 et ${HEURES_MAX} heures.`);
    setOccupe(true);
    setEtat('Lecture des sentiers et recherche de boucles…');
    surCentrer(depart);
    try {
      const trouvees = await bouclesAutour([depart], { heures: h, vitesseKmh: reglages.vitesseKmh, monteeMh: reglages.monteeMh, ...(Number(montee) > 0 ? { monteeMax: Number(montee) } : {}) });
      if (!monte.current) return;
      surBoucles(trouvees);
      surMontrer(trouvees.length ? vuesDe(trouvees) : null);
      setEtat(trouvees.length ? '' : 'Aucune boucle de cette durée ici. Essayez une autre durée' + (Number(montee) > 0 ? ', plus de montée' : '') + ', ou un départ plus près des sentiers.');
    } catch (e) {
      if (!monte.current) return;
      if (e instanceof SansDepart) setEtat('Pas de sentier à moins de 500 m de ce point en France. Choisissez un autre départ.');
      else {
        noter('boucles', e);
        setEtat(navigator.onLine ? 'Les sentiers de l’IGN n’ont pas répondu. Réessayez.' : 'Pas de réseau : la recherche de boucles en a besoin.');
      }
    } finally {
      if (monte.current) setOccupe(false);
    }
  };

  const partirDIci = () => {
    setEtat('Recherche de votre position…');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => monte.current && void chercher([coords.longitude, coords.latitude]),
      () => monte.current && setEtat('Position inconnue. Touchez plutôt le départ sur la carte.'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  };
  const toucher = () => {
    setAttente(!attente);
    setEtat('');
    surPoser(attente ? null : (p) => void chercher(p));
  };

  return (
    <section className="boucles" aria-label="Proposer une boucle">
      <label>Durée de marche (h)<input type="number" min="1" max={HEURES_MAX} step="0.5" value={heures} onChange={(e) => setHeures(e.target.value)} /></label>
      <label>Montée au plus (m)<input type="number" min="50" max="3000" step="50" value={montee} placeholder="sans limite" onChange={(e) => setMontee(e.target.value)} /></label>
      <p>D’où partez-vous ?</p>
      <div className="ligne">
        <button type="button" className="btn" disabled={occupe} onClick={partirDIci}>De ma position</button>
        <button type="button" className="btn" disabled={occupe} aria-pressed={attente} onClick={toucher}>{attente ? 'Touchez le départ sur la carte…' : 'D’un point sur la carte'}</button>
      </div>
      <ChercherLieu surChoix={(p) => void chercher(p)} />
      {etat && <p role="status">{etat}</p>}
      {boucles.length > 0 && !occupe && (
        <>
          <ul className="liste randos">
            {boucles.map((b, i) => (
              <li key={`${b.cap}-${b.metres}`}>
                <button type="button" className="choix" onClick={() => surOuvrir(traceDe(b))}>
                  <i className={`pastille b${i}`} aria-hidden="true" />
                  <span>
                    <strong>{nomDe(b)}</strong>
                    <small>{formaterDistance(b.metres)}, + {b.plus} m, {formaterDuree(b.heures)}{b.haut !== null && `, jusqu’à ${Math.round(b.haut)} m`}</small>
                    <small>{Math.round(b.sentiers * 100)} % sur sentiers et chemins{b.repasse >= 0.05 && `, ${Math.round(b.repasse * 100)} % marché deux fois`}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="note">Trouvées d’après les sentiers de l’IGN, sans connaître leur état, les propriétés privées ni les troupeaux. Ouvrez-en une et regardez-la de près avant de partir.</p>
        </>
      )}
    </section>
  );
}
