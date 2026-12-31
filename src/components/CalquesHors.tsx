// Alentours, relief LiDAR et pentes de l'IGN à garder sur le téléphone, en plus de la carte.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useEcranAllume } from '../hooks/useEcranAllume';
import { assezDePlace, cleLot, compterManquantes, direBilan, direPoids, SURCOUCHES, telechargerLot, tuilesAutour, tuilesSurcouche, type SurcoucheId } from '../lib/cartes';
import { supprimerCartes } from '../lib/db';
import { noter, noterDans } from '../lib/erreurs';
import { loinDeFrance } from '../lib/territoires';
import { MAX_TUILES, OCTETS_PAR_TUILE } from '../lib/tiles';
import type { Randonnee, Tuile } from '../types';

interface Props {
  rando: Randonnee;
  /** La carte elle-même se télécharge : un seul lot à la fois. */
  occupe: boolean;
  surOccupe: (oui: boolean) => void;
}

interface Lot { id: SurcoucheId | 'autour'; nom: string; detail: string; octets: number; gabarit: string; tuiles: Tuile[] }

function Ligne({ lot: { id, nom, detail, octets, gabarit, tuiles }, rando, occupe, surOccupe }: Props & { lot: Lot }) {
  const [manquantes, setManquantes] = useState<number | null>(null);
  const [arret, setArret] = useState<AbortController | null>(null);
  const [avance, setAvance] = useState(0);
  const [message, setMessage] = useState('');
  useEcranAllume(arret !== null);
  const compter = useCallback(() => compterManquantes(gabarit, tuiles).then(setManquantes).catch(noterDans('compte des calques')), [gabarit, tuiles]);
  useEffect(() => void compter(), [compter]);

  async function prendre() {
    const controle = new AbortController();
    setArret(controle);
    surOccupe(true);
    try {
      if (!(await assezDePlace(gabarit, tuiles, octets))) return;
      setMessage('');
      setAvance(0);
      const bilan = await telechargerLot(cleLot(rando.id, id), gabarit, tuiles, controle.signal, setAvance);
      setMessage(bilan?.faites === tuiles.length ? '' : direBilan(bilan, tuiles.length));
    } catch (e) {
      noter('téléchargement d’un calque', e);
      setMessage('Téléchargement interrompu. Relancez pour compléter.');
    } finally {
      setArret(null);
      surOccupe(false);
      void compter();
    }
  }

  async function retirer() {
    try {
      await supprimerCartes(cleLot(rando.id, id));
      setMessage('');
    } catch (e) {
      noter('suppression d’un calque', e);
      setMessage('Suppression impossible. Réessayez.');
    }
    void compter();
  }

  const presentes = manquantes === null ? 0 : tuiles.length - manquantes;
  const complet = manquantes === 0;
  return (
    <li>
      <strong>{nom}</strong>
      <small>{detail}. {complet ? '✓ sur le téléphone' : `${direPoids((manquantes ?? tuiles.length) * octets)} environ${presentes ? ', incomplet' : ''}`}</small>
      {tuiles.length > MAX_TUILES ? <p className="note">Trop grand : réduisez la portion.</p> : (
        <div className="ligne">
          {!complet && !arret && <button type="button" className="btn" disabled={occupe || manquantes === null} onClick={() => void prendre()} aria-label={`Télécharger ${nom}`}>{presentes ? 'Compléter' : 'Télécharger'}</button>}
          {arret && <button type="button" className="btn" onClick={() => arret.abort()}>Arrêter</button>}
          {presentes > 0 && !arret && <button type="button" className="btn" disabled={occupe} onClick={() => void retirer()} aria-label={`Supprimer ${nom}`}>Supprimer</button>}
        </div>
      )}
      {arret && <progress max={tuiles.length} value={avance} aria-label={`Téléchargement, ${nom}`} />}
      {message && <p role="status">{message}</p>}
    </li>
  );
}

export default function CalquesHors({ rando, occupe, surOccupe }: Props) {
  const [enCours, setEnCours] = useState(false);
  const { ligne, sorties, plansB, pois } = rando;
  const surcouches = useMemo(() => (loinDeFrance(ligne) ? [] : (Object.keys(SURCOUCHES) as SurcoucheId[]).map((id): Lot => ({ id, ...SURCOUCHES[id], ...tuilesSurcouche(id, ligne) }))), [ligne]);
  const autour = useMemo((): Lot => ({ id: 'autour', nom: 'Échappatoires et refuges à l’écart', detail: 'la carte autour des sorties, des plans B et des refuges loin du tracé', octets: OCTETS_PAR_TUILE, ...tuilesAutour({ ligne, sorties, plansB, pois }) }), [ligne, sorties, plansB, pois]);
  if (!surcouches.length) return null;
  const signaler = (oui: boolean) => { setEnCours(oui); surOccupe(oui); };
  return (
    <>
      <h4>En plus, sans réseau</h4>
      <ul className="liste">
        {[...(autour.tuiles.length ? [autour] : []), ...surcouches].map((lot) => <Ligne key={lot.id} lot={lot} rando={rando} occupe={occupe || enCours} surOccupe={signaler} />)}
      </ul>
      <p className="note">Relief et pentes : à afficher avec le bouton « Calques » de la carte.</p>
    </>
  );
}
