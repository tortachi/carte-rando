// Découper un long itinéraire en morceaux de quelques jours, de préférence de gare à gare.
import Icone from './Icone';
import { noter } from '../lib/erreurs';
import { useMemo, useState } from 'react';
import { lireCatalogue } from '../lib/catalogue';
import { profilIgn } from '../lib/elevation';
import { creerFiche, resituer, type FicheItineraire } from '../lib/fiche';
import { decouper, type Morceau } from '../lib/ouPartir';
import { garesLeLong } from '../lib/sources/transports';
import { formaterDistance, formaterDuree } from '../lib/temps';
import type { Position, Reglages } from '../types';
import { direAcces } from './OuPartir';

interface Props {
  /** Identifiant Waymarked Trails, si l'itinéraire vient de là. */
  id: string | undefined;
  ligne: Position[];
  total: number;
  reglages: Reglages;
  surChoisir: (de: number, a: number) => void;
}

export default function Decoupage({ id, ligne, total, reglages, surChoisir }: Props) {
  const [fiche, setFiche] = useState<FicheItineraire | null>(null);
  const [etat, setEtat] = useState<'' | 'lecture' | 'echec'>('');
  const [jours, setJours] = useState(4);
  const morceaux = useMemo(() => (fiche ? decouper(fiche, jours, reglages.heuresParJour, reglages) : []), [fiche, jours, reglages]);

  async function preparer() {
    if (fiche || etat === 'lecture') return;
    setEtat('lecture');
    try {
      const connue = id === undefined ? undefined : (await lireCatalogue().catch(() => null))?.fiches[id];
      if (connue) setFiche(connue);
      else {
        const [profil, gares] = await Promise.all([profilIgn(ligne), garesLeLong(ligne)]);
        setFiche(creerFiche(ligne, profil, gares));
      }
      setEtat('');
    } catch (e) {
      noter('découpage', e);
      setEtat('echec');
    }
  }
  const choisir = (m: Morceau) => surChoisir(resituer(ligne, total, fiche!, m.de), resituer(ligne, total, fiche!, m.a));

  return (
    <details className="fiche" onToggle={(e) => e.currentTarget.open && void preparer()}>
      <summary><Icone nom="ciseaux" /><span>Découper en plusieurs randos</span></summary>
      {etat === 'lecture' && <p role="status">Recherche des gares et du relief…</p>}
      {etat === 'echec' && <p className="alerte">Le service ne répond pas. <button type="button" className="btn" onClick={() => void preparer()}>Réessayer</button></p>}
      {fiche && (
        <>
          <label>Jours de marche au plus{' '}
            <select value={jours} onChange={(e) => setJours(Number(e.target.value))}>
              {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </label>
          <ul className="liste idees">
            {morceaux.map((m, i) => (
              <li key={`${m.de.d}-${m.a.d}`}>
                <strong>{i + 1}. Du km {Math.round(m.de.d / 1000)} au km {Math.round(m.a.d / 1000)}</strong>
                <small>{formaterDistance(m.a.d - m.de.d)} · + {m.plus} m · {m.jours} jour{m.jours > 1 ? 's' : ''} de {formaterDuree(m.heures / m.jours)} environ</small>
                <small>Départ : {direAcces(m.de)}</small>
                <small>Arrivée : {direAcces(m.a)}</small>
                {m.trop && <small className="trop">⚠ Plus de {jours} jours : aucune gare ni aucun car connu pour couper avant.</small>}
                <button type="button" className="btn" onClick={() => choisir(m)}>Choisir ce morceau</button>
              </li>
            ))}
          </ul>
          <p className="note">Journées de {String(reglages.heuresParJour).replace('.', ',')} h de marche au plus, sans les pauses. Horaires des trains et des cars à vérifier.</p>
        </>
      )}
    </details>
  );
}
