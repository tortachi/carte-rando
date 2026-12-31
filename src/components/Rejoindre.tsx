// Hors du tracé : par quels sentiers le rejoindre, avec la distance et le temps. Marche sans réseau.
import { useEffect, useRef, useState } from 'react';
import { lireSentiers } from '../lib/db';
import { direAge, POSITION_UTILE_MS } from '../lib/etat';
import { noter } from '../lib/erreurs';
import { rejoindre, resteARejoindre, type Retour } from '../lib/rejoindre';
import { decompacter } from '../lib/reseau';
import { formaterDistance, formaterDuree } from '../lib/temps';
import type { Position, Randonnee, Reglages } from '../types';

interface Props {
  rando: Randonnee;
  reglages: Reglages;
  position: Position;
  precision: number;
  /** Heure de cette position : on a pu marcher depuis. */
  le: number;
  /** Dernier avancement connu le long du tracé. */
  avant: number;
  /** Où l'on va ce soir. */
  but: { nom: string; d: number };
  /** Le chemin choisi, à montrer sur la carte ; null pour l'effacer. */
  surRetour: (ligne: Position[] | null) => void;
}

const km = (d: number) => (d / 1000).toFixed(1).replace('.', ',');

export default function Rejoindre({ rando, reglages, position, precision, le, avant, but, surRetour }: Props) {
  const [retours, setRetours] = useState<Retour[] | null>(null);
  const [choisi, setChoisi] = useState(0);
  const [etat, setEtat] = useState('');
  const effacer = useRef(surRetour);
  effacer.current = surRetour;
  const parti = useRef(false);
  // Revenu sur le tracé, ou sorti de l'écran : le chemin de retour n'a plus lieu d'être.
  useEffect(() => {
    parti.current = false;
    return () => {
      parti.current = true;
      effacer.current(null);
    };
  }, []);

  async function chercher() {
    setEtat('Recherche des sentiers…');
    try {
      const sentiers = await lireSentiers(rando.id);
      if (!sentiers) return setEtat('Les sentiers des environs ne sont pas sur ce téléphone : touchez « Actualiser les données » dans « Préparer », avec du réseau.');
      // Laisse l'écran dire qu'il cherche avant un calcul qui l'occupe.
      await new Promise((ok) => setTimeout(ok, 30));
      if (parti.current) return;
      const trouves = rejoindre(decompacter(sentiers), rando.ligne, rando.profil, position, avant, but.d, reglages);
      setRetours(trouves);
      setChoisi(0);
      surRetour(trouves[0]?.ligne ?? null);
      setEtat(trouves.length ? '' : 'Aucun sentier connu ne ramène au tracé depuis ici. Revenez sur vos pas, marqués sur la carte.');
    } catch (e) {
      noter('rejoindre le tracé', e);
      setEtat('Calcul impossible. Revenez sur vos pas, marqués sur la carte.');
    }
  }

  const actuel = retours?.[choisi];
  const reste = actuel && resteARejoindre(actuel.ligne, position, precision);
  return (
    <section className="but" aria-label="Rejoindre le tracé">
      {Date.now() - le > POSITION_UTILE_MS && <p className="alerte">Calculé depuis votre position d’il y a {direAge(Date.now() - le)}. Si vous avez marché, touchez d’abord « Me situer ».</p>}
      {!retours?.length && <button type="button" className="btn main" onClick={() => void chercher()}>Rejoindre le tracé par les sentiers</button>}
      {actuel && (
        <>
          <small>Rejoindre le tracé, en rouge sur la carte</small>
          {retours.map((r, i) => (
            <label key={r.d} className="coche">
              {retours.length > 1 && <input type="radio" name="retour" checked={i === choisi} onChange={() => { setChoisi(i); surRetour(r.ligne); }} />}
              <span>
                <strong>{i === 0 ? 'Au plus vite' : 'Pour arriver plus tôt'} : {formaterDuree(r.heures)}</strong>
                <small>
                  {formaterDistance(r.metres)} · + {r.plus} m · − {r.moins} m · tracé retrouvé au km {km(r.d)}
                  {r.jusquAuBut !== null ? ` · ${but.nom} en ${formaterDuree(r.jusquAuBut)} au total` : ` · ${but.nom} est derrière`}
                  {r.approche > 25 && ` · sentier à ${Math.round(r.approche)} m d’ici, à vol d’oiseau`}
                  {r.route > 0.1 && ` · ${Math.round(r.route * 100)} % sur route`}
                </small>
              </span>
            </label>
          ))}
          {reste === null || reste === undefined
            ? <p className="alerte" role="status">Vous n’êtes plus sur ce chemin.</p>
            : <p role="status">Encore {formaterDistance(reste)} avant le tracé.</p>}
          <button type="button" className="btn" onClick={() => void chercher()}>Recalculer depuis ici</button>
          <p className="note">D’après les sentiers de l’IGN : ni la neige, ni les fermetures, ni les passages exposés ne sont connus. Un doute, un sentier effacé : revenez sur vos pas.</p>
        </>
      )}
      {etat && <p role="status">{etat}</p>}
    </section>
  );
}
